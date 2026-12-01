# KuryenTrack · AutoMeter

React, TypeScript and Vite frontend for the Revision 2.1 research prototype.

```sh
npm ci
npm run dev
```

A fresh browser opens **Sign in**. Use any valid email and a non-empty sample password, then choose **Pilot site** or **My household**. The browser stores the selected preview session. It does not store the password. Settings also exposes Digital / Instrument mode, freeze and resume controls, and repeatable meter scenarios. The sample device claim uses serial `AM-3A` and code `PILOT-3A`. Account flows and all readings are simulated locally in the browser.

`npm run build` type-checks and produces the static prototype in `dist/`. Configure SPA fallback when serving it from a static host.

To exercise device management, open **Devices → Provision meter** in the **Pilot site** preview. Enter a serial, generate a claim code, then open **Claim meter** and redeem it. The meter appears under Unit 3A with **Awaiting readings**. Return to **Pilot site** in Settings to transfer the meter or renew an unclaimed code. Registry changes are stored in this browser.

### Meralco rate feed

Billing loads Meralco's published typical-household rate with its billing month and source. During `npm run dev`, Vite checks Meralco on demand and caches successful results for 15 minutes. The static build serves the verified JSON snapshot. Run `npm run rates:refresh` before rebuilding and publishing to update that snapshot. A failed refresh preserves the saved copy.

Sample usage has a fixed timeline. Billing applies the published rate for the selected sample month, while the reference panel shows the latest rate in the feed. Settings also accepts a manual peso-per-kWh rate from your bill.
