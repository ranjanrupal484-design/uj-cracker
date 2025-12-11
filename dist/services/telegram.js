"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initTelegram = initTelegram;
exports.sendScreenshotToTelegram = sendScreenshotToTelegram;
exports.isTelegramEnabled = isTelegramEnabled;
// @ts-ignore
const node_telegram_bot_api_1 = __importDefault(require("node-telegram-bot-api"));
const promises_1 = __importDefault(require("fs/promises"));
let telegramBot = null;
let telegramChatId = null;
function initTelegram(botToken, chatId) {
    if (!botToken || !chatId) {
        console.warn('Telegram bot token or chat ID not provided. Telegram integration disabled.');
        return false;
    }
    try {
        telegramBot = new node_telegram_bot_api_1.default(botToken, { polling: false });
        telegramChatId = chatId;
        console.log('✓ Telegram bot initialized successfully');
        return true;
    }
    catch (error) {
        console.error('Error initializing Telegram bot:', error instanceof Error ? error.message : error);
        return false;
    }
}
async function sendScreenshotToTelegram(screenshotPath) {
    if (!telegramBot || !telegramChatId) {
        console.warn('Telegram bot not initialized. Skipping Telegram send.');
        return false;
    }
    try {
        console.log('Sending screenshot to Telegram...');
        // Send the screenshot
        const photoBuffer = await promises_1.default.readFile(screenshotPath);
        await telegramBot.sendPhoto(telegramChatId, photoBuffer, {
            caption: '📸 Coding Question Screenshot'
        });
        console.log('✓ Screenshot sent to Telegram');
        return true;
    }
    catch (error) {
        console.error('Error sending to Telegram:', error instanceof Error ? error.message : error);
        return false;
    }
}
function isTelegramEnabled() {
    return telegramBot !== null && telegramChatId !== null;
}
