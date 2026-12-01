# Telegram & WhatsApp Bot Edge Function Deployment Guide

The repository ships a maintained Supabase Edge Function at `supabase/functions/telegram-bot/index.ts`.
Never embed Telegram tokens or Supabase `service_role` keys in client-side React code or browser storage.

## 1. Create a Telegram Bot
1. Message **@BotFather** on Telegram and run `/newbot`.
2. Copy the bot HTTP API token.
3. Get your numeric Telegram Chat ID from **@userinfobot**.

## 2. Configure Supabase Edge Function Secrets
```bash
npx supabase secrets set \
  TELEGRAM_BOT_TOKEN="<your_telegram_bot_token>" \
  TELEGRAM_WEBHOOK_SECRET="<strong_random_secret>" \
  TELEGRAM_ALLOWED_CHAT_ID="<your_numeric_chat_id>" \
  TELEGRAM_FINANCE_USER_ID="<your_supabase_auth_user_uuid>"
```

## 3. Deploy & Register Webhook
```bash
npx supabase functions deploy telegram-bot --no-verify-jwt

curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://<YOUR_PROJECT_REF>.supabase.co/functions/v1/telegram-bot",
    "secret_token": "<your_strong_random_secret>"
  }'
```

Incoming updates are authenticated using the `x-telegram-bot-api-secret-token` header and restricted to `TELEGRAM_ALLOWED_CHAT_ID`.
