# Hourbank

Local-first time tracker for hourly work. Clock in/out, edit shifts, track unpaid hours, and cash out when you're ready to get paid.

## Desktop app (Electron)

### Easiest launch
Double-click **Hourbank** on your Desktop, or:

`C:\Users\carso\hourbank\release\win-unpacked\Hourbank.exe`

### Dev mode (hot reload)
```bash
npm run electron:dev
```

### Rebuild the Windows app after code changes
```bash
npm run electron:build
```
Outputs go in `release/` (including `win-unpacked\Hourbank.exe`).

## Browser (optional)

```bash
npm run dev
```

Open the URL Vite prints (usually `http://127.0.0.1:5173`).

Data is stored locally via `localStorage`.
