// 飞船图集只在进站时解一次。拆出的位图转交主线程，保留原图逐帧的尺寸和透明度。
self.onmessage = async function (event) {
  var data = event.data, atlas, cells = [];
  try {
    atlas = await createImageBitmap(data.blob);
    var cols = data.cols, w = atlas.width / cols, h = atlas.height / Math.ceil(data.n / cols);
    for (var i = 0; i < data.n; i += 1) {
      cells.push(await createImageBitmap(atlas, (i % cols) * w, Math.floor(i / cols) * h, w, h));
    }
    self.postMessage({ w: w, h: h, cells: cells }, cells);
  } catch (e) {
    cells.forEach(function (cell) { cell.close(); });
    self.postMessage(null);
  } finally {
    if (atlas) { atlas.close(); }
  }
};
