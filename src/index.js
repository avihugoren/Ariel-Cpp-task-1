/**
 * WhatsApp Flight Search Bot - Entry Point
 * Uses whatsapp-web.js to connect to WhatsApp and handle flight searches
 */
require('dotenv').config();

const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const logger = require('./logger');
const { handleMessage, getWelcomeMessage } = require('./handlers');

// ─── Configuration ───────────────────────────────────────────────────────────
const BOT_NAME = process.env.BOT_NAME || 'FlightBot';
const ALLOWED_NUMBERS = process.env.ALLOWED_NUMBERS
  ? process.env.ALLOWED_NUMBERS.split(',').map(n => n.trim())
  : []; // Empty = allow all

// ─── WhatsApp Client ─────────────────────────────────────────────────────────
const client = new Client({
  authStrategy: new LocalAuth({ clientId: 'flight-bot' }),
  puppeteer: {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--single-process',
      '--disable-gpu',
    ],
  },
});

// ─── QR Code (for initial authentication) ───────────────────────────────────
client.on('qr', (qr) => {
  logger.info('QR Code received. Scan with WhatsApp to log in.');
  qrcode.generate(qr, { small: true });
  console.log('\n📱 Scan the QR code above with your WhatsApp app:');
  console.log('   WhatsApp → Settings → Linked Devices → Link a Device\n');
});

// ─── Ready ───────────────────────────────────────────────────────────────────
client.on('ready', () => {
  logger.info(`${BOT_NAME} is ready!`);
  console.log(`\n✅ ${BOT_NAME} is online and ready to receive messages!\n`);
});

// ─── Auth Success ─────────────────────────────────────────────────────────────
client.on('authenticated', () => {
  logger.info('WhatsApp authentication successful');
});

// ─── Auth Failure ─────────────────────────────────────────────────────────────
client.on('auth_failure', (msg) => {
  logger.error('WhatsApp authentication failed', { msg });
  process.exit(1);
});

// ─── Disconnected ─────────────────────────────────────────────────────────────
client.on('disconnected', (reason) => {
  logger.warn('WhatsApp client disconnected', { reason });
  // Attempt reconnect after 5 seconds
  setTimeout(() => {
    logger.info('Attempting to reconnect...');
    client.initialize();
  }, 5000);
});

// ─── Message Handler ─────────────────────────────────────────────────────────
client.on('message', async (message) => {
  try {
    // Ignore group messages and status updates
    if (message.from === 'status@broadcast') return;
    const chat = await message.getChat();
    if (chat.isGroup) {
      // In groups, only respond if bot is @mentioned or message starts with !flight
      const body = message.body || '';
      if (!body.startsWith('!flight') && !body.startsWith('!search')) return;
    }

    // Access control: if ALLOWED_NUMBERS is set, only respond to those
    if (ALLOWED_NUMBERS.length > 0 && !ALLOWED_NUMBERS.includes(message.from)) {
      logger.warn('Message from unauthorized number', { from: message.from });
      return;
    }

    await handleMessage(client, message);

  } catch (error) {
    logger.error('Error handling message', {
      error: error.message,
      stack: error.stack,
      from: message.from,
    });

    try {
      await client.sendMessage(
        message.from,
        '❌ An error occurred. Please try again or type *reset* to start over.'
      );
    } catch (sendError) {
      logger.error('Failed to send error message', { error: sendError.message });
    }
  }
});

// ─── Graceful Shutdown ───────────────────────────────────────────────────────
async function shutdown() {
  logger.info('Shutting down...');
  try {
    await client.destroy();
  } catch (e) {
    // ignore
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { error: error.message, stack: error.stack });
});
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection', { reason });
});

// ─── Start ───────────────────────────────────────────────────────────────────
logger.info(`Starting ${BOT_NAME}...`);
client.initialize();
