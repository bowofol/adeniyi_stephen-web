# Adeniyi Stephen Bowofoluwa — Portfolio

A 3D portfolio built with plain HTML, CSS and JavaScript. There is no build step and there are no runtime dependencies.

## Files

- `index.html`: the portfolio (hero, selected work, about, services, process, contact)
- `resume.html`: a concise resume (print-friendly)
- `styles.css`: all styles, including the resume page
- `script.js`: navigation, reveals, active section, process timeline, copy-email
- `scene.js`: the 3D objects in the hero and contact sections, drawn with plain WebGL. Colours are at the top of the file
- `assets/work/`: real screenshots of the live projects (WebP)
- `assets/adeniyi-stephen.jpg`: optimised portrait
- `favicon.svg`

## Palette

Gold `#D6B56D` · Deep Gold `#A9813A` · Black `#0A0A0A` · Raised Black `#171717` · Ivory `#F0F0E8` · Muted `#A8A8AD`

## Local preview

Serve the folder with any static server, for example `npx serve .`, and open the URL it prints.
You can also open `index.html` directly in a browser.

## Before deployment

- Confirm that `tentaccion99@gmail.com` remains the preferred enquiry address.
- Add a production URL and an `og:image` to the metadata in `index.html` once a domain exists.
- Retake the screenshots in `assets/work/` when projects change.

## Deployment

This is a static site configured for Vercel. Leave the build command empty and use the repository root.
