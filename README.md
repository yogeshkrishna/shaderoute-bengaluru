# ShadeRoute Bengaluru

ShadeRoute is an installable phone app for reporting hot and cool public places across Bengaluru. Residents can mark heat hotspots, as well as places that feel cooler or offer shade. The project team can review clusters and share a summary with civic teams.

[Open the live app](https://shaderoute-bengaluru.vercel.app/)

## Present it now

On Windows, double-click **Present ShadeRoute.cmd**. Keep the launcher window open during the presentation. It opens an existing preview or starts one on a free local port. The first launch installs missing dependencies and builds the app if needed. Use Node.js 22.12 or newer.

1. Open the map and allow location access. If you are outside Bengaluru or prefer manual placement, search for a neighbourhood.
2. Tap **Mark hotspot** or **Report a cool spot**. The pin starts at your Bengaluru GPS position or a neighbourhood you selected in search. Drag it, tap a spot, or use the crosshair before submitting if you need to choose or confirm the location.
3. Open **Spots**, then choose **Heat** or **Cool spots**. Use **Hotzones** or **Coolzones** to see report rankings, view zones on the map, or download a CSV. **My activity** shows your own reports and resolution updates.

The local build saves real reports in the current browser. Local reports are on-device only. Once the production app has cached its files, its bundled Bengaluru map and on-device reporting work offline. Shared mode queues a submission made offline and sends it when the app is online again.

For development, run <code>npm ci</code>, then <code>npm run dev</code>.

## Contribute

1. [Fork the repository](https://github.com/yogeshkrishna/shaderoute-bengaluru/fork) and create a branch in your fork.
2. Run <code>npm ci</code> and <code>npm run dev</code> to try your changes. Local reporting works with on-device storage. Use your own Supabase test project if you need to exercise shared reporting.
3. Run <code>npm run build</code> and open a pull request against <code>main</code>. Include what you changed and how you checked it.

Merges to <code>main</code> deploy to the live app through Vercel. Use <code>.env.example</code> for configuration names and keep credentials in your local environment or your deployment's environment settings.

## Set up the shared app

### 1. Create the Supabase project

1. Create a Supabase project. In the **SQL Editor**, run [the hotspot migration](supabase/migrations/202612100001_hotspots.sql), [the phone alert migration](supabase/migrations/202612100002_hotspot_push.sql), [the individual report pins migration](supabase/migrations/202612100003_hotspot_public_pins.sql), and [the report types migration](supabase/migrations/202612170001_hotspot_report_kind.sql), in that order.
2. In **Authentication → Sign In / Providers**, enable **Anonymous Sign-Ins** so residents can report without entering an email address. Keep Email enabled so admins can sign in.
3. In **Authentication → Users**, create and confirm a project administrator’s email account with a strong password. Copy its user UUID. Run the following with that account’s UUID in place of the example.

   <pre>insert into public.hotspot_admins (user_id)
   values ('00000000-0000-0000-0000-000000000000')
   on conflict do nothing;</pre>

4. Copy the **Project URL** and **publishable key** into the matching settings below. For local development, copy [.env.example](.env.example) to <code>.env.local</code> and restart the dev server. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) · [Anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous)

### 2. Deploy the full project to Vercel

Import the project repository in Vercel, choose **Vite**, set the build command to <code>npm run build</code>, and set the output directory to <code>dist</code>. Import the root with <code>api/</code> so Vercel deploys the phone alert function alongside the frontend. You can also run <code>npx vercel</code> from this folder to create and link a preview project directly. Set the following **Project → Settings → Environment Variables** for **Production**, then deploy or redeploy Production. With the CLI, use <code>npx vercel --prod</code>. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite) · [Vercel CLI deploy](https://vercel.com/docs/cli/deploy)

| Variable | Purpose |
| --- | --- |
| <code>VITE_SUPABASE_URL</code> | Supabase project URL |
| <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> | Supabase publishable key |
| <code>VITE_VAPID_PUBLIC_KEY</code> | Optional public key for phone alerts |
| <code>VAPID_PRIVATE_KEY</code> | Optional private key for phone alerts, server only |
| <code>VAPID_SUBJECT</code> | Operator contact for push, for example <code>mailto:team@example.org</code> |
| <code>SUPABASE_SECRET_KEY</code> | Supabase <code>sb_secret_…</code> key for phone alerts, server only |

To generate the phone alert key pair, run the following locally after installing dependencies. Put the two values in their matching Vercel variables and deploy again. Keep the private key and Supabase service key out of Git and variables prefixed with <code>VITE_</code>.

<pre>node --input-type=module -e "import { generateVAPIDKeys } from 'web-push'; console.log(generateVAPIDKeys())"</pre>

### 3. Install on a phone

Share the stable Vercel production HTTPS domain. Open it in a private browser window first to confirm that people outside your account can access the app.

- **Android.** Open the Vercel HTTPS link in Chrome. In the menu, choose **Install app** or **Add to Home screen**, then open the icon. [Chrome installation](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en)
- **iPhone.** Open the link in Safari. Tap **Share → Add to Home Screen** and enable **Open as Web App** if shown. Open the installed app before opting into phone alerts. [Apple installation](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27) · [iPhone web push support](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## Record and verify a resolution

1. On the installed app, submit a real report. In **My activity**, choose **Enable phone alerts** if you want device notifications. This attaches the device to the guest session that submitted the report.
2. On a second browser, reload the shared map to verify the new area is visible. **Spots → Heat → Download hotspot CSV** exports cell centres, counts, and report dates. Share the file with the relevant government contact.
3. Once the team confirms the action taken at a location, open **About → Project admin**, sign in, select the matching area, record what was done, and confirm the resolution. The area’s cell ID appears in the list and the CSV.
4. Reload the second browser. The resolved area is removed from the active map. Every affected resident sees a resolution update in **My activity**, and subscribed devices can receive a phone alert. Use **Retry pending phone alerts** in Project admin if delivery is deferred.
5. A later report can reopen an area. Previous reports stay in residents’ private histories, and retrying an old submission leaves its resolution intact.

A project admin records confirmed actions based on information from the government or another responsible team. There is no automatic municipal status feed.

## About the data

**All reports** shows individual active submissions. Nearby map pins appear as one marker with the total report count. For new reports, the reporter sees the exact selected point saved in Supabase, and other users see a point rounded to five decimal places. Older reports retain their original publicly shared area centres.

In **Cool spots**, green **P** pins show shaded public places from published sources. Open a pin to see the source and start a cool spot report if you have visited. Numbered markers and Coolzones come from resident reports.

**Hotzones** and **Coolzones** use separate sets of reports to find the densest circles with a 20 m radius. A zone needs at least three active reports. An overlapping circle appears when it adds at least two reports beyond those covered by the higher-ranked zones. Zones are ranked by count and then by latest report date. Open a zone to see its boundary, seven-day activity in Bengaluru time, and individual reports. Each zone CSV exports ranked centres and activity totals. Overlapping zones can share reports, so adding their totals can count the same report twice.

The street map counts each report once when grouping ordinary markers. The heat report CSV summarises the approximately 220 m reporting areas used for resolutions. Each resident session can have one active heat report and one active cool report per reporting area. Cool reports and the heat resolution workflow are independent. Clearing browser data or switching browsers may end access to a guest identity.

The city map uses OpenStreetMap data rendered with MapLibre. Detailed online tiles come from OpenFreeMap and OpenMapTiles. The bundled Bengaluru street map is available for offline viewing. [OpenStreetMap attribution](https://www.openstreetmap.org/copyright) · [OpenFreeMap](https://openfreemap.org/) · [MapLibre](https://maplibre.org/maplibre-gl-js/docs/)
