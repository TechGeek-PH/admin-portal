/* TechGeekPH Client Portal — get a photo ready for upload (Chat photos and payment receipts).
   Phone cameras often give 5–15 MB photos, or files with no / an unusual type (image/jpg, empty, HEIC), which the
   upload limits refuse. This reads the real file type from the bytes, keeps small JPG/PNG/WEBP files as they are, and
   re-encodes everything else as a JPEG of at most 2048 px (≈0.3–1.5 MB) with the photo's orientation applied.
   window.tgPrepareImage(file, { maxBytes, keepUnder }) -> Promise<File>; throws an Error with a client-friendly message. */
(() => {
  'use strict';
  if (window.tgPrepareImage) return;

  async function sniff(file) {
    try {
      const b = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
      if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
      if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
      const brand = String.fromCharCode(...b.slice(4, 12));
      if (/^ftyp(heic|heix|hevc|hevx|mif1|msf1|heis|avif)/.test(brand)) return 'image/heic';
      if (String.fromCharCode(...b.slice(0, 3)) === 'GIF') return 'image/gif';
    } catch (_) { /* fall through */ }
    return '';
  }

  async function decode(file) {
    if ('createImageBitmap' in window) {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_) { /* try <img> */ }
    }
    const url = URL.createObjectURL(file);
    try {
      return await new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('decode'));
        img.src = url;
      });
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  }

  function toBlob(canvas, quality) {
    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', quality));
  }

  const baseName = (name) => (String(name || 'photo').replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'photo');

  window.tgPrepareImage = async function tgPrepareImage(file, opts = {}) {
    const maxBytes = opts.maxBytes || 5 * 1024 * 1024;       // what the server accepts
    const keepUnder = opts.keepUnder || 1.5 * 1024 * 1024;   // small JPG/PNG/WEBP are sent unchanged
    if (!file || !file.size) throw new Error('Please choose a photo first.');
    const type = await sniff(file);
    const plain = ['image/jpeg', 'image/png', 'image/webp'].includes(type);
    if (plain && file.size <= keepUnder) {
      return file.type === type ? file : new File([file], `${baseName(file.name)}.${type.split('/')[1].replace('jpeg', 'jpg')}`, { type });
    }
    let img;
    try {
      img = await decode(file);
    } catch (_) {
      if (plain && file.size <= maxBytes) return new File([file], file.name || 'photo', { type });
      throw new Error(type === 'image/heic'
        ? "This phone photo format (HEIC) can't be opened here. Please take a screenshot of it, or set your camera to \"Most Compatible\" / JPG, then try again."
        : "This file isn't a photo we can upload. Please choose a JPG or PNG photo or screenshot.");
    }
    const w = img.width || img.naturalWidth;
    const h = img.height || img.naturalHeight;
    let side = 2048;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const scale = Math.min(1, side / Math.max(w, h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await toBlob(canvas, attempt < 2 ? 0.85 : 0.75);
      if (blob && blob.size <= Math.min(maxBytes, 3 * 1024 * 1024)) {
        if (img.close) img.close();
        return new File([blob], `${baseName(file.name)}.jpg`, { type: 'image/jpeg' });
      }
      side = Math.round(side * 0.75);
    }
    if (img.close) img.close();
    throw new Error('This photo is too large to upload. Please take a screenshot of it and try again.');
  };
})();
