// A real, click to load YouTube embed. Loading a full YouTube iframe
// on page load pulls in third party tracking scripts and cookies
// before anyone has actually asked to watch anything. This shows a
// real thumbnail (YouTube's own public thumbnail endpoint, no API
// key needed) with a play button, and only builds the real iframe
// once the visitor actually clicks. Same pattern real, respected
// sites use (often called a lite embed), hand rolled here rather
// than pulled in as a dependency since the whole thing is a few
// lines of real DOM work.
export function createLiteYoutube(videoId, title) {
  const wrap = document.createElement('div');
  wrap.className = 'oa-lite-yt';

  const thumb = document.createElement('button');
  thumb.className = 'oa-lite-yt-thumb';
  thumb.type = 'button';
  thumb.setAttribute('aria-label', `Play video: ${title}`);
  thumb.style.backgroundImage = `url(https://img.youtube.com/vi/${videoId}/hqdefault.jpg)`;

  const playIcon = document.createElement('span');
  playIcon.className = 'oa-lite-yt-play';
  playIcon.textContent = '\u25B6';
  thumb.appendChild(playIcon);

  const caption = document.createElement('span');
  caption.className = 'oa-lite-yt-caption';
  caption.textContent = title;
  thumb.appendChild(caption);

  thumb.addEventListener('click', () => {
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube.com/embed/${videoId}?autoplay=1`;
    iframe.title = title;
    iframe.frameBorder = '0';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    wrap.replaceChild(iframe, thumb);
  });

  wrap.appendChild(thumb);
  return wrap;
}
