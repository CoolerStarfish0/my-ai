const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");
const pngToIco = require("png-to-ico");

async function main() {
  const root = path.join(__dirname, "..");
  const assets = path.join(root, "assets");
  const svgPath = path.join(assets, "axon-icon.svg");
  const pngPath = path.join(assets, "axon-icon.png");
  const icoPath = path.join(assets, "axon-icon.ico");

  fs.mkdirSync(assets, { recursive: true });
  const png = await sharp(svgPath).resize(512, 512).png().toBuffer();
  fs.writeFileSync(pngPath, png);
  fs.writeFileSync(icoPath, await pngToIco(png));
  console.log("Generated Axon PNG and Windows ICO icons.");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
