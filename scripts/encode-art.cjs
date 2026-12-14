// Only encode finished RGB pixels. All drawing happens in render-art.cpp.
const fs = require("node:fs");
const sharp = require(require.resolve("sharp", { paths: [process.cwd()] }));
const data = fs.readFileSync(0);
for (let i = 0; i < data.length;) {
  const end = data.indexOf(10, i);
  const [name, w, h, depth] = data.toString("ascii", i, end).split(" ");
  const channels = Number(depth || 3), width = Number(w), height = Number(h);
  i = end + 1 + width * height * channels;
  sharp(data.subarray(end + 1, i), { raw: {width, height, channels} })
    .webp({ quality: 91, lossless: name === "paper" || name === "perf" })
    .toFile(`public/art/${name}.webp`);
}
