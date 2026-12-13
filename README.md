# Apex Pass on Render

## Quick setup

1. Unzip the download on your computer. Create an empty private repository at https://github.com/new.
2. Choose **uploading an existing file** or **Add file → Upload files**. Drag the contents of the extracted folder into GitHub, including the entire public folder. Commit the changes. Check that package.json, server.js, drive.js, schema.sql and public appear together at the repository root.
3. In https://dashboard.render.com choose **New → Web Service**. Connect GitHub, authorize this repository and select it.
4. Choose **Node**, branch **main** (or your default branch), and leave Root Directory empty. Set Build Command to `npm run build` and Start Command to `npm start`. Choose Free if available for your account. Leave environment variables empty.
5. Click **Deploy Web Service**. Once live, open the HTTPS onrender.com address and share that address with friends. The free instance can take about a minute to wake up after inactivity.

## Keep your driver

By default this server forwards game requests to the original Apex Pass site. Keep that site published. Players on both URLs can drive together. Before switching, open Multiplayer → Recovery code on the original site. On your own Render site, choose Use a recovery code. Keep the code private and only enter it on deployments you trust. Car settings and personal lap times stay in the original browser per site.

## Optional independent hosting

For a separate player database, attach a persistent disk to a paid Render Web Service at /var/data and set APEX_DATA_DIR to /var/data. This starts an empty SQLite database and separates multiplayer from the original site. Existing accounts do not migrate. Use one instance and back up your data. Without persistent storage, local player data can disappear on restart. Never commit your database or recovery code.

For local development with Node 24, run `npm start` and open http://localhost:10000. Use an external APEX_DATA_DIR folder for isolated tests.

[Render Web Services](https://render.com/docs/web-services) · [Free instances](https://render.com/docs/free) · [Persistent disks](https://render.com/docs/disks)

