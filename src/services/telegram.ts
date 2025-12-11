// @ts-ignore
import TelegramBot from 'node-telegram-bot-api';
import fs from 'fs/promises';

let telegramBot: TelegramBot | null = null;
let telegramChatId: string | null = null;

export function initTelegram(botToken: string, chatId: string) {
  if (!botToken || !chatId) {
    console.warn('Telegram bot token or chat ID not provided. Telegram integration disabled.');
    return false;
  }

  try {
    telegramBot = new TelegramBot(botToken, { polling: false });
    telegramChatId = chatId;
    console.log('✓ Telegram bot initialized successfully');
    return true;
  } catch (error) {
    console.error('Error initializing Telegram bot:', error instanceof Error ? error.message : error);
    return false;
  }
}

export async function sendScreenshotToTelegram(screenshotPath: string): Promise<boolean> {
  if (!telegramBot || !telegramChatId) {
    console.warn('Telegram bot not initialized. Skipping Telegram send.');
    return false;
  }

  try {
    console.log('Sending screenshot to Telegram...');
    
    // Send the screenshot
    const photoBuffer = await fs.readFile(screenshotPath);
    await telegramBot.sendPhoto(telegramChatId, photoBuffer, {
      caption: '📸 Coding Question Screenshot'
    });

    console.log('✓ Screenshot sent to Telegram');
    return true;
  } catch (error) {
    console.error('Error sending to Telegram:', error instanceof Error ? error.message : error);
    return false;
  }
}

export function isTelegramEnabled(): boolean {
  return telegramBot !== null && telegramChatId !== null;
}
