# Kaloria deployment

Based on Athoi123/KALORIA_AI main at 3a0704dbf4b3422533a7da8a1d2aeb16a1c67f94. This is a source snapshot. Do not deploy it over the older Athoi123/kaloria repository.

1. Back up the database. Review supabase_schema.sql and run it in the dedicated Kaloria Supabase project before deploying. It preserves records and restricts direct access to the two tables to the server. Check for other direct database clients before changing grants.
2. Configure both Vercel Preview and Production using .env.example. Use separate databases for preview and production. Use a new random SESSION_SECRET of at least 32 bytes, stable across instances. Generate it with python -c "import secrets; print(secrets.token_urlsafe(48))". Keep the Supabase service role key server-side. Replace exposed USDA and Gemini keys, revoke old ones and verify API access and quota. GEMINI_MODELS is optional and accepts comma-separated model IDs enabled for the key.
3. Use the repository root and vercel.json. Test on a preview before switching production. Check registration, logout, login, profile edits, manual and photo logs, sign-in again, meal history and coach replies. Confirm the target database receives the correct rows. Do not use real patient data for testing.
4. Profiles lacking a usable password_hash require a verified owner reset. Existing plaintext local development profiles migrate on login. Do not assign shared default passwords. No email reset service is included.

For local tests use Python 3.12 in a clean virtual environment, install requirements.txt and run python -m unittest discover -s tests. Start the app with python -m uvicorn app:app. Local development without database settings uses .tmp JSON files. Never use that storage for production. The dashboard groups meals by browser date. The daily-health API uses UTC. XP, avatar and challenge selections remain browser-local. AI and nutrition tests use simulated providers. Stress and hydration labels are static demo content.
