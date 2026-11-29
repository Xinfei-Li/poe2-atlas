(() => {
  'use strict';
  const $ = (id) => document.getElementById(id),
    dialog = $('image-dialog'),
    preview = $('image-preview');
  let generation = 0,
    url = null,
    file = null;
  function clear() {
    preview.removeAttribute('src');
    preview.hidden = true;
    $('image-original').removeAttribute('href');
    if (url) URL.revokeObjectURL(url);
    url = null;
    file = null;
    $('image-save').disabled = true;
    $('image-share').hidden = true;
  }
  $('export-image').onclick = async () => {
    const current = ++generation;
    clear();
    $('image-status').textContent = '正在生成长图…';
    dialog.showModal();
    try {
      const result = AtlasImage.render(ATLAS_DATA, AtlasEditor.get());
      const filename =
        ($('archive-title').value.trim() || '异界天赋')
          .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
          .slice(0, 80) + '-手机长图.png';
      const output = await AtlasImage.png(result);
      if (current !== generation || !dialog.open) return;
      file = new File([output.blob], filename, { type: 'image/png' });
      url = URL.createObjectURL(output.blob);
      preview.src = url;
      preview.hidden = false;
      $('image-original').href = url;
      $('image-save').disabled = false;
      try {
        $('image-share').hidden = !navigator.canShare?.({ files: [file] });
      } catch {
        $('image-share').hidden = true;
      }
      $('image-status').textContent =
        `${output.width} × ${output.height} · 点击图片可查看原图，手机也可长按图片保存。`;
    } catch (error) {
      if (current === generation && dialog.open)
        $('image-status').textContent = '生成失败：' + error.message;
    }
  };
  $('image-save').onclick = () => {
    if (!file || !url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
  };
  $('image-share').onclick = async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name !== 'AbortError')
        $('image-status').textContent = '暂时无法分享，请使用“保存图片”或长按图片保存。';
    }
  };
  $('image-close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    generation++;
    clear();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      dialog.close();
  });
})();
