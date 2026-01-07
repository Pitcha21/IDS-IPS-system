import discord
from config.loader import load_config
from alerts.discord import remove_pending_whitelist

config = load_config()
TOKEN = config.get("discord_bot_token")  # Discord bot token
CHANNEL_ID = int(config.get("discord_admin_channel", 0))  # Channel to listen in

intents = discord.Intents.default()
intents.message_content = True
client = discord.Client(intents=intents)

@client.event
async def on_ready():
    print(f"[BOT] Logged in as {client.user}")

@client.event
async def on_message(message):
    if message.author.bot:
        return
    if message.channel.id != CHANNEL_ID:
        return

    if message.content.startswith("!allow "):
        ip = message.content.split()[1]
        remove_pending_whitelist(ip)
        await message.channel.send(f"? IP `{ip}` removed from pending and added to whitelist")

client.run(TOKEN)
