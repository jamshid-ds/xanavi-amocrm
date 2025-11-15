#!/usr/bin/env python3
"""
Telegram Bot for AI Chat Analytics
Allows users to authenticate and ask analytics questions via Telegram
"""

import os
import logging
import asyncio
import aiohttp
from typing import Dict
from dotenv import load_dotenv
from telegram import Update, ReplyKeyboardMarkup, ReplyKeyboardRemove
from telegram.ext import (
    Application,
    CommandHandler,
    MessageHandler,
    ContextTypes,
    ConversationHandler,
    filters,
)

# Load environment variables
load_dotenv()

# Configure logging
logging.basicConfig(
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    level=logging.INFO
)
logger = logging.getLogger(__name__)

# API Configuration
API_BASE_URL = os.getenv("API_BASE_URL", "http://localhost:8000")
TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN")

# Conversation states
USERNAME, PASSWORD = range(2)

# In-memory session storage (Telegram ID -> JWT token)
# In production, use Redis or database
user_sessions: Dict[int, str] = {}


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Handle /start command - begin authentication flow"""
    telegram_id = update.effective_user.id

    # Check if already authenticated
    if telegram_id in user_sessions:
        await update.message.reply_text(
            "✅ Вы уже авторизованы!\n\n"
            "Задайте мне вопрос об аналитике звонков, например:\n"
            "• Как дела у Асадбека на этой неделе?\n"
            "• Сколько звонков за сегодня?\n"
            "• Кто лучший оператор за месяц?\n\n"
            "Для выхода используйте /logout"
        )
        return ConversationHandler.END

    await update.message.reply_text(
        "👋 Добро пожаловать в AI Analytics Bot!\n\n"
        "Для начала работы необходимо авторизоваться.\n\n"
        "📝 Введите ваш username:"
    )
    return USERNAME


async def receive_username(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Receive username and ask for password"""
    username = update.message.text.strip()
    context.user_data['username'] = username

    await update.message.reply_text(
        f"Отлично! Username: {username}\n\n"
        "🔒 Теперь введите ваш пароль:"
    )
    return PASSWORD


async def receive_password(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Receive password and authenticate"""
    password = update.message.text.strip()
    username = context.user_data.get('username')
    telegram_id = update.effective_user.id

    # Delete password message for security
    try:
        await update.message.delete()
    except Exception as e:
        logger.warning(f"Could not delete password message: {e}")

    # Show loading message
    loading_msg = await update.effective_message.reply_text("🔄 Авторизация...")

    # Authenticate via API
    try:
        async with aiohttp.ClientSession() as session:
            async with session.post(
                f"{API_BASE_URL}/api/auth/login",
                json={"username": username, "password": password}
            ) as response:
                if response.status == 200:
                    data = await response.json()
                    jwt_token = data.get('token')

                    # Store session
                    user_sessions[telegram_id] = jwt_token

                    await loading_msg.edit_text(
                        "✅ Авторизация успешна!\n\n"
                        "Теперь вы можете задавать вопросы об аналитике звонков.\n\n"
                        "Примеры вопросов:\n"
                        "• Как дела у Асадбека на этой неделе?\n"
                        "• Сколько звонков за сегодня?\n"
                        "• Кто лучший оператор за месяц?\n"
                        "• Какой самый популярный продукт?\n\n"
                        "Для выхода: /logout"
                    )
                    return ConversationHandler.END
                else:
                    error_data = await response.json()
                    error_msg = error_data.get('detail', 'Неизвестная ошибка')

                    await loading_msg.edit_text(
                        f"❌ Ошибка авторизации: {error_msg}\n\n"
                        "Попробуйте снова: /start"
                    )
                    return ConversationHandler.END

    except Exception as e:
        logger.error(f"Authentication error: {e}")
        await loading_msg.edit_text(
            f"❌ Ошибка подключения к серверу.\n\n"
            "Проверьте, что backend запущен и попробуйте снова: /start"
        )
        return ConversationHandler.END


async def cancel(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Cancel authentication flow"""
    await update.message.reply_text(
        "❌ Авторизация отменена.\n\n"
        "Для повторной попытки используйте /start"
    )
    return ConversationHandler.END


async def logout(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle /logout command"""
    telegram_id = update.effective_user.id

    if telegram_id in user_sessions:
        del user_sessions[telegram_id]
        await update.message.reply_text(
            "👋 Вы вышли из системы.\n\n"
            "Для повторной авторизации: /start"
        )
    else:
        await update.message.reply_text(
            "ℹ️ Вы не авторизованы.\n\n"
            "Для авторизации используйте: /start"
        )


async def help_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle /help command"""
    help_text = """
🤖 AI Analytics Bot - Помощь

📊 Что я умею:
Отвечаю на вопросы об аналитике звонков на естественном языке.

🔐 Команды:
/start - Начать работу / Авторизация
/logout - Выход из системы
/help - Показать эту справку

💡 Примеры вопросов:
• Как дела у Асадбека на этой неделе?
• Сколько звонков за последние 24 часа?
• Кто лучший оператор за месяц?
• Какой самый популярный продукт?
• Средний балл качества звонков за неделю?

📝 Подсказки:
- Вопросы можно задавать на русском, английском или узбекском
- Система понимает разные форматы дат и имен
- Можно спрашивать про операторов, продукты, качество звонков
"""
    await update.message.reply_text(help_text)


async def handle_question(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle user questions - send to AI chat API"""
    telegram_id = update.effective_user.id
    question = update.message.text.strip()

    # Check authentication
    if telegram_id not in user_sessions:
        await update.message.reply_text(
            "🔒 Вы не авторизованы.\n\n"
            "Для начала работы используйте: /start"
        )
        return

    jwt_token = user_sessions[telegram_id]

    # Show typing indicator
    await update.message.chat.send_action("typing")

    try:
        async with aiohttp.ClientSession() as session:
            headers = {
                "Authorization": f"Bearer {jwt_token}",
                "Content-Type": "application/json"
            }

            async with session.post(
                f"{API_BASE_URL}/api/chat",
                json={"message": question},
                headers=headers
            ) as response:
                if response.status == 200:
                    data = await response.json()
                    ai_response = data.get('response', 'Нет ответа')

                    # Send AI response (without dashboard link as per requirements)
                    await update.message.reply_text(ai_response, parse_mode='Markdown')

                elif response.status == 401:
                    # Token expired or invalid
                    del user_sessions[telegram_id]
                    await update.message.reply_text(
                        "🔒 Сессия истекла.\n\n"
                        "Пожалуйста, авторизуйтесь снова: /start"
                    )
                else:
                    error_data = await response.json()
                    error_msg = error_data.get('detail', 'Неизвестная ошибка')
                    await update.message.reply_text(
                        f"❌ Ошибка: {error_msg}\n\n"
                        "Попробуйте переформулировать вопрос."
                    )

    except asyncio.TimeoutError:
        await update.message.reply_text(
            "⏱️ Превышено время ожидания ответа.\n\n"
            "Попробуйте задать вопрос попроще или повторите позже."
        )
    except Exception as e:
        logger.error(f"Error handling question: {e}")
        await update.message.reply_text(
            "❌ Произошла ошибка при обработке вопроса.\n\n"
            "Проверьте, что backend работает, и попробуйте снова."
        )


async def error_handler(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle errors"""
    logger.error(f"Update {update} caused error {context.error}")

    if update and update.effective_message:
        await update.effective_message.reply_text(
            "❌ Произошла непредвиденная ошибка.\n\n"
            "Попробуйте снова или обратитесь к администратору."
        )


def main() -> None:
    """Start the Telegram bot"""
    # Check token
    if not TELEGRAM_BOT_TOKEN:
        logger.error("TELEGRAM_BOT_TOKEN not found in environment variables!")
        return

    logger.info(f"Starting Telegram bot...")
    logger.info(f"API Base URL: {API_BASE_URL}")

    # Create application
    application = Application.builder().token(TELEGRAM_BOT_TOKEN).build()

    # Authentication conversation handler
    auth_conv = ConversationHandler(
        entry_points=[CommandHandler("start", start)],
        states={
            USERNAME: [MessageHandler(filters.TEXT & ~filters.COMMAND, receive_username)],
            PASSWORD: [MessageHandler(filters.TEXT & ~filters.COMMAND, receive_password)],
        },
        fallbacks=[CommandHandler("cancel", cancel)],
    )

    # Add handlers
    application.add_handler(auth_conv)
    application.add_handler(CommandHandler("logout", logout))
    application.add_handler(CommandHandler("help", help_command))
    application.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_question))

    # Error handler
    application.add_error_handler(error_handler)

    # Start bot
    logger.info("✅ Bot started successfully!")
    logger.info("Press Ctrl+C to stop")

    application.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
