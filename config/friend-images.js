const FOLDER_ID = '1KkUDuj4hXliqx3pcksw6Zv1NAM8i3RgO';
const FOLDER_URL = `https://drive.google.com/embeddedfolderview?id=${FOLDER_ID}`;
const IMAGE_EXTENSION = /\.(jpe?g|png|gif)$/i;

/**
 * Pull [{ id, name }] out of Drive's embedded folder view, keeping only
 * images Discord can render (HEIC and everything else is dropped).
 */
function parseFolderHtml(html) {
  const files = [];
  // Each file is a <div class="flip-entry" id="entry-<fileId>"> ... flip-entry-title">name<
  for (const chunk of html.split('<div class="flip-entry"').slice(1)) {
    const idMatch = chunk.match(/id="entry-([^"]+)"/);
    const nameMatch = chunk.match(/class="flip-entry-title">([^<]*)</);
    if (!idMatch || !nameMatch) continue;
    const name = nameMatch[1];
    if (IMAGE_EXTENSION.test(name)) files.push({ id: idMatch[1], name });
  }
  return files;
}

module.exports = { FOLDER_URL, parseFolderHtml };
