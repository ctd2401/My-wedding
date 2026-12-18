# wedding

This template should help get you started developing with Vue 3 in Vite.

## Wedding slideshow

Open `https://wedding.duychienbichhang.site` to view the wedding photo slideshow.
The legacy `/about-us` and `/wedding` paths redirect to the wedding subdomain or
site root. Add `.avif`, `.gif`, `.jpeg`,
`.jpg`, `.png`, or `.webp` images to `src/assets/anhcuoi`. Photos are shown in
filename order and advance every five seconds; use names such as `01-ceremony.jpg`
to control their order.

Add `.aac`, `.m4a`, `.mp3`, `.ogg`, or `.wav` audio files to
`src/assets/nhacnen` for background music. Tracks play in filename order and
repeat; use the on-page button to play or pause. If browser autoplay is blocked,
select **Bật nhạc nền**.

On the first visit, guests can submit their name and a wish or choose **Không
gửi**. Submitted wishes are saved in `src/data/wishes.json` and displayed one
at a time in the lower-left corner. The app needs its Node server to save wishes:
use `npm run dev` for development, or run `npm run build` followed by `npm start`
to serve the production site and API together.

### Deploy behind Nginx with HTTPS

On an Ubuntu/Debian server, point the `wedding` DNS A/AAAA record to the server
and allow inbound ports 80 and 443. Build the app, start `npm start` as a
persistent service on the server, then run this from the project directory:

```sh
sudo bash deploy/setup-nginx-ssl.sh your-email@example.com
```

The script installs Nginx and Certbot, proxies requests to `127.0.0.1:4174`,
and obtains a Let's Encrypt certificate for
`https://wedding.duychienbichhang.site`. The Node server binds to localhost by
default so clients use Nginx rather than reaching the app port directly.

Scroll below the slideshow to find the invitation. On desktop, the 3D book is
rendered with `flipbook-vue`: tap the cover to open it, drag a page to turn it,
or tap an open page to return to the cover. On mobile, swipe horizontally to
view the cover, left page, and right page in order. In the gift section, tap
each red envelope to reveal its corresponding wedding QR code. The cover's QR
code links to directions. A small compatibility patch prevents recursive Vue
updates during page turns; npm install reapplies it automatically.

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar) (and disable Vetur).

## Recommended Browser Setup

- Chromium-based browsers (Chrome, Edge, Brave, etc.):
  - [Vue.js devtools](https://chromewebstore.google.com/detail/vuejs-devtools/nhdogjmejiglipccpnnnanhbledajbpd)
  - [Turn on Custom Object Formatter in Chrome DevTools](http://bit.ly/object-formatters)
- Firefox:
  - [Vue.js devtools](https://addons.mozilla.org/en-US/firefox/addon/vue-js-devtools/)
  - [Turn on Custom Object Formatter in Firefox DevTools](https://fxdx.dev/firefox-devtools-custom-object-formatters/)

## Type Support for `.vue` Imports in TS

TypeScript cannot handle type information for `.vue` imports by default, so we replace the `tsc` CLI with `vue-tsc` for type checking. In editors, we need [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar) to make the TypeScript language service aware of `.vue` types.

## Customize configuration

See [Vite Configuration Reference](https://vite.dev/config/).

## Project Setup

```sh
npm install
```

### Compile and Hot-Reload for Development

```sh
npm run dev
```

### Type-Check, Compile and Minify for Production

```sh
npm run build
```
