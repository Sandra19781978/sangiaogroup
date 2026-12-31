const siteRoot = new URL(document.documentElement.dataset.siteRoot, window.location.href);

function siteUrl(path) {
  return path.startsWith('/') && !path.startsWith('//')
    ? new URL(path.slice(1), siteRoot).href
    : path;
}

function resolveSiteUrls(body) {
  for (const attribute of ['href', 'src', 'poster']) {
    body.querySelectorAll(`[${attribute}^="/"]`).forEach((element) => {
      element.setAttribute(attribute, siteUrl(element.getAttribute(attribute)));
    });
  }
}

function setUpNavigation() {
  const menu = document.querySelector('.menu-toggle');
  const navigation = document.querySelector('#navigation');
  const openLabel = menu.getAttribute('aria-label');
  const languageMenu = document.querySelector('.language-menu');
  const languageButton = languageMenu.querySelector('summary');

  function setMenu(open) {
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? menu.dataset.closeLabel : openLabel);
    navigation.classList.toggle('is-open', open);
  }

  menu.hidden = false;
  menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') === 'false'));
  navigation.addEventListener('click', (event) => {
    if (event.target.closest('a')) setMenu(false);
  });

  document.body.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (languageMenu.open) {
      languageMenu.open = false;
      languageButton.focus();
    } else if (menu.getAttribute('aria-expanded') === 'true') {
      setMenu(false);
      menu.focus();
    }
  });
}

function setUpMap() {
  const toggle = document.querySelector('.map-toggle');
  const panel = document.querySelector('#map-panel');
  const frame = panel.querySelector('iframe');
  const loadLabel = toggle.textContent;

  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    const opening = panel.hidden;
    if (opening && !frame.hasAttribute('src')) frame.src = frame.dataset.src;
    panel.hidden = !opening;
    toggle.setAttribute('aria-expanded', String(opening));
    toggle.textContent = opening ? toggle.dataset.hideLabel : loadLabel;
  });
}

function setUpWelcomeVideo() {
  const video = document.querySelector('#welcome-video');
  const play = document.querySelector('.welcome-play');

  function showVideoControls() {
    const moveFocus = document.activeElement === play;
    play.hidden = true;
    if (moveFocus) video.focus();
  }

  function playVideo() {
    if (video.ended) video.currentTime = 0;
    video.play().catch(() => { play.hidden = false; });
  }

  play.hidden = false;
  play.addEventListener('click', playVideo);
  video.addEventListener('playing', showVideoControls);

  return {
    video,
    position() {
      return video.paused || video.ended ? null : video.currentTime;
    },
    resumeAt(time) {
      video.currentTime = time;
      playVideo();
    },
    stop() {
      video.removeEventListener('playing', showVideoControls);
      video.pause();
    },
  };
}

let welcomePlayback;

function setUpPage() {
  setUpNavigation();
  setUpMap();
  welcomePlayback = setUpWelcomeVideo();
}

function languageLinks() {
  return Array.from(document.querySelectorAll('.language-options a[hreflang]'));
}

function languageFromAddress() {
  const url = new URL(window.location.href);
  const route = url.pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
  return url.searchParams.get('lang')
    ?? languageLinks().find((link) => new URL(link.href).pathname === route)?.hreflang;
}

function rememberLanguage(language) {
  const url = new URL(window.location.href);
  url.pathname = siteRoot.pathname;
  if (language === 'es') url.searchParams.delete('lang');
  else url.searchParams.set('lang', language);
  history.pushState(null, '', url);
}

function focusLanguageButton() {
  const menu = document.querySelector('.language-menu');
  menu.open = false;
  menu.querySelector('summary').focus({ preventScroll: true });
}

let latestLanguageRequest = 0;

async function showLanguage(language, fromSelector = false) {
  const link = languageLinks().find((option) => option.hreflang === language);
  if (!link) return;

  const request = ++latestLanguageRequest;
  if (language === document.documentElement.lang) {
    document.documentElement.removeAttribute('aria-busy');
    if (fromSelector) focusLanguageButton();
    return;
  }

  document.documentElement.setAttribute('aria-busy', 'true');
  try {
    const response = await fetch(siteUrl(`/language-pages/${language.toLowerCase()}.json`));
    if (!response.ok) throw new Error('Language page unavailable');
    const page = await response.json();
    if (request !== latestLanguageRequest) return;
    if (page.language !== language || !page.body) throw new Error('Invalid language page');

    const currentScroll = window.scrollY;
    const hash = window.location.hash;
    const parsed = new DOMParser().parseFromString(page.body, 'text/html');
    const nextBody = document.adoptNode(parsed.body);
    resolveSiteUrls(nextBody);
    const nextVideo = nextBody.querySelector('#welcome-video');
    const playbackTime = welcomePlayback.position();
    const video = welcomePlayback.video;
    welcomePlayback.stop();
    video.setAttribute('aria-label', nextVideo.getAttribute('aria-label'));
    video.replaceChildren(...nextVideo.childNodes);
    nextVideo.replaceWith(video);
    video.load();
    document.documentElement.lang = page.language;
    document.documentElement.dir = page.direction;
    document.title = page.title;
    document.querySelector('meta[name="description"]').content = page.description;
    document.querySelector('link[rel="canonical"]').href = siteUrl(page.canonical);
    document.body.replaceWith(nextBody);
    setUpPage();
    if (playbackTime !== null) welcomePlayback.resumeAt(playbackTime);

    if (fromSelector) {
      rememberLanguage(language);
      focusLanguageButton();
    }
    const section = hash && document.getElementById(hash.slice(1));
    if (section) section.scrollIntoView();
    else window.scrollTo(0, currentScroll);
  } catch {
    if (request !== latestLanguageRequest) return;
    const fallback = new URL(link.href);
    fallback.hash = window.location.hash;
    if (fallback.href !== window.location.href) window.location.assign(fallback);
  } finally {
    if (request === latestLanguageRequest) document.documentElement.removeAttribute('aria-busy');
  }
}

document.addEventListener('click', (event) => {
  const link = event.target.closest('.language-options a[hreflang]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  showLanguage(link.hreflang, true);
});

function useLanguageFromAddress() {
  const language = languageFromAddress();
  if (language) showLanguage(language);
}

setUpPage();
window.addEventListener('popstate', useLanguageFromAddress);
useLanguageFromAddress();
