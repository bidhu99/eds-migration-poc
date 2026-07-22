/* global WebImporter */

/**
 * AEM page to Edge Delivery Services document-authoring importer.
 *
 * Covered source components:
 * - .heroslider.section                       -> Carousel
 * - .featureCardRandomLogic.section           -> Cards, grouped by source row
 * - .thincarousalbanner.section               -> Thin Carousel
 * - .video.section[data-type="video"]         -> Video
 * - .video.section[data-type="financial-report"] -> Feature
 * - .text.section                             -> Default semantic content
 * - .featurecards.section[data-type="article"] -> Cards, grouped by source row
 * - .multiplelinkblock.section                -> Link List
 * - .iconslider.section                       -> Icon Slider
 *
 * Notes:
 * - Owl Carousel clones are excluded.
 * - Repeated component instances create separate EDS blocks.
 * - Components are emitted in source-page order.
 * - Set KEEP_SOURCE_LINKS to true only for an authorized migration.
 */

const SOURCE_ORIGIN = 'https://www.kotak.bank.in';
const KEEP_SOURCE_LINKS = false;

const COMPONENT_SELECTOR = [
  '.text.section',
  '.heroslider.section',
  '.featureCardRandomLogic.section',
  '.thincarousalbanner.section',
  '.video.section',
  '.featurecards.section',
  '.multiplelinkblock.section',
  '.iconslider.section',
  '.modal.overlay-currentnode.success-modal.get-help-popup[class*="form-success-modal-"]',
].join(',');

function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function absoluteURL(value, origin = SOURCE_ORIGIN) {
  if (!value) return '';

  const firstValue = String(value)
    .split(',')[0]
    .trim()
    .split(/\s+/)[0];

  try {
    return new URL(firstValue, origin).href;
  } catch (error) {
    console.warn('Unable to normalize URL:', value);
    return firstValue;
  }
}

function targetURL(value) {
  const normalized = absoluteURL(value);
  return KEEP_SOURCE_LINKS ? normalized : '#';
}

function titleCaseIdentifier(value) {
  return cleanText(value)
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function parseSrcset(srcset) {
  if (!srcset) return [];

  return srcset
    .split(',')
    .map((candidate) => {
      const parts = candidate.trim().split(/\s+/);
      return {
        url: parts[0] || '',
        width: Number.parseInt(parts[1], 10) || 0,
      };
    })
    .filter((candidate) => candidate.url);
}

function bestImageURL(image) {
  if (!image) return '';

  /*
   * Prefer authored lazy-load and responsive sources. Some pages use
   * transparent placeholders in src while the real asset is in data-src,
   * data-srcset, srcset, or a parent picture/source element.
   */
  const direct = image.getAttribute('data-src')
    || image.getAttribute('data-lazy-src')
    || image.getAttribute('data-original')
    || image.getAttribute('data-image');

  if (direct && !direct.startsWith('data:image')) {
    return absoluteURL(direct);
  }

  const candidates = parseSrcset(
    image.getAttribute('data-srcset') || image.getAttribute('srcset'),
  ).sort((a, b) => b.width - a.width);

  if (candidates.length) return absoluteURL(candidates[0].url);

  const picture = image.closest('picture');
  const source = picture?.querySelector(
    'source[media*="min-width"][data-srcset], '
    + 'source[media*="min-width"][srcset], '
    + 'source[data-srcset], source[srcset]',
  );
  const sourceCandidates = parseSrcset(
    source?.getAttribute('data-srcset') || source?.getAttribute('srcset'),
  ).sort((a, b) => b.width - a.width);

  if (sourceCandidates.length) return absoluteURL(sourceCandidates[0].url);

  const src = image.getAttribute('src') || '';
  return src && !src.startsWith('data:image') ? absoluteURL(src) : '';
}

function createImage(document, imageURL, altText) {
  if (!imageURL) return '';

  const image = document.createElement('img');
  image.src = imageURL;
  image.alt = cleanText(altText) || 'Content image';
  return image;
}

function createLink(document, href, label) {
  if (!href) return null;

  const paragraph = document.createElement('p');
  const link = document.createElement('a');
  link.href = targetURL(href);
  link.textContent = cleanText(label) || 'Learn more';
  paragraph.append(link);
  return paragraph;
}

function cleanClonedElement(element) {
  const clone = element.cloneNode(true);

  clone.querySelectorAll('script, style, link, input, iframe, audio, svg')
    .forEach((node) => node.remove());

  [clone, ...clone.querySelectorAll('*')].forEach((node) => {
    node.removeAttribute('id');
    node.removeAttribute('class');
    node.removeAttribute('style');

    [...node.attributes].forEach((attribute) => {
      if (attribute.name.startsWith('data-')) {
        node.removeAttribute(attribute.name);
      }
    });
  });

  return clone;
}

function cloneRichContent(document, sourceElement) {
  if (!sourceElement || !cleanText(sourceElement.textContent)) return null;

  const wrapper = document.createElement('div');
  [...sourceElement.childNodes].forEach((node) => wrapper.append(node.cloneNode(true)));
  return cleanClonedElement(wrapper);
}

function createMetadataBlock(document) {
  const sourceTitle = cleanText(document.querySelector('title')?.textContent);
  const sourceDescription = document.querySelector('meta[name="description"]')
    ?.getAttribute('content') || '';

  return WebImporter.Blocks.createBlock(document, {
    name: 'Metadata',
    cells: [
      ['Title', sourceTitle || 'Homepage Migration POC'],
      ['Description', cleanText(sourceDescription) || 'Document-based Edge Delivery Services migration demonstration.'],
      ['Robots', 'noindex, nofollow'],
    ],
  });
}

/* -------------------------------------------------------------------------- */
/* Text component                                                             */
/* -------------------------------------------------------------------------- */

function transformTextComponent(document, component) {
  const sourceText = component.querySelector('.cmp-text');
  if (!sourceText) return [];

  return [...sourceText.children]
    .filter((child) => cleanText(child.textContent))
    .map((child) => cleanClonedElement(child));
}

/* -------------------------------------------------------------------------- */
/* Hero slider                                                                */
/* -------------------------------------------------------------------------- */

function heroSlideTitle(slide) {
  const title = slide.querySelector('.hero-banner-title');
  return cleanText(title?.getAttribute('data-des-title') || title?.textContent);
}

function heroSlideDescription(slide) {
  return cleanText(slide.querySelector('.hero-banner-desc')?.textContent);
}

function heroSlideImageURL(slide) {
  const image = slide.querySelector('picture img');
  const original = image?.getAttribute('data-src')
    || image?.getAttribute('data-lazy-src')
    || image?.getAttribute('src');

  if (original && !original.startsWith('data:image')) return absoluteURL(original);

  const desktopSource = slide.querySelector('picture source[media*="min-width"]');
  return absoluteURL(
    desktopSource?.getAttribute('data-srcset')
      || desktopSource?.getAttribute('srcset')
      || '',
  );
}

function getUniqueHeroSlides(component) {
  let slides = [...component.querySelectorAll(
    '.owl-item:not(.cloned) .hero-carousel-item',
  )];

  if (!slides.length) {
    slides = [...component.querySelectorAll('.hero-carousel-item')];
  }

  const unique = [];
  const seen = new Set();

  slides.forEach((slide) => {
    const key = [
      heroSlideTitle(slide),
      heroSlideDescription(slide),
      heroSlideImageURL(slide),
    ].join('|');

    if (key && !seen.has(key)) {
      seen.add(key);
      unique.push(slide);
    }
  });

  console.log(`Unique Hero Slider slides found: ${unique.length}`);
  return unique;
}

function createHeroCarouselBlock(document, component) {
  const rows = getUniqueHeroSlides(component).map((slide) => {
    const title = heroSlideTitle(slide);
    const description = heroSlideDescription(slide);
    const image = createImage(document, heroSlideImageURL(slide), title || 'Promotional banner');
    const content = [];

    if (title) {
      const heading = document.createElement('h2');
      heading.textContent = title;
      content.push(heading);
    }

    if (description) {
      const paragraph = document.createElement('p');
      paragraph.textContent = description;
      content.push(paragraph);
    }

    const sourceLink = slide.querySelector('.btn-box a[href]');
    const link = createLink(
      document,
      sourceLink?.getAttribute('href'),
      sourceLink?.textContent,
    );
    if (link) content.push(link);

    return [image || '', content];
  });

  if (!rows.length) return null;

  return WebImporter.Blocks.createBlock(document, {
    name: 'Carousel',
    cells: rows,
  });
}

/* -------------------------------------------------------------------------- */
/* Random logic product card group                                            */
/* -------------------------------------------------------------------------- */

function getRandomCardGroup(component) {
  return component.closest('.row') || component.parentElement;
}

function getRandomCards(group) {
  return [...group.querySelectorAll(
    '.featureCardRandomLogic.section .main-white-box',
  )];
}

function randomCardImageURL(card) {
  const image = card.querySelector('img.em-img');
  const candidates = parseSrcset(
    image?.getAttribute('data-srcset') || image?.getAttribute('srcset'),
  ).sort((a, b) => b.width - a.width);

  return candidates.length ? absoluteURL(candidates[0].url) : bestImageURL(image);
}

function createRandomFeatureCardsBlock(document, cards) {
  const rows = cards.map((card) => {
    const category = cleanText(card.querySelector('.info-title')?.textContent);
    const title = cleanText(card.querySelector('.em-title')?.textContent);
    const description = cleanText(card.querySelector('.em-desc')?.textContent);
    const sourceImage = card.querySelector('img.em-img');
    const image = createImage(
      document,
      randomCardImageURL(card),
      sourceImage?.getAttribute('alt') || title || category,
    );
    const content = [];

    if (category) {
      const paragraph = document.createElement('p');
      const strong = document.createElement('strong');
      strong.textContent = category;
      paragraph.append(strong);
      content.push(paragraph);
    }

    if (title) {
      const heading = document.createElement('h3');
      heading.textContent = title;
      content.push(heading);
    }

    if (description) {
      const paragraph = document.createElement('p');
      paragraph.textContent = description;
      content.push(paragraph);
    }

    const sourceLink = card.querySelector('.em-cta[href]');
    const link = createLink(
      document,
      sourceLink?.getAttribute('href'),
      sourceLink?.textContent,
    );
    if (link) content.push(link);

    return [image || '', content];
  }).filter((row) => row[0] || row[1].length);

  if (!rows.length) return null;

  return WebImporter.Blocks.createBlock(document, {
    name: 'Cards',
    cells: rows,
  });
}

function createRandomFeatureCardBlocks(document, group, cardsPerBlock = 3) {
  const cards = getRandomCards(group);
  const blocks = [];

  for (let index = 0; index < cards.length; index += cardsPerBlock) {
    const chunk = cards.slice(index, index + cardsPerBlock);
    const block = createRandomFeatureCardsBlock(document, chunk);
    if (block) blocks.push(block);
  }

  console.log(
    `Random Feature Cards: ${cards.length} cards -> ${blocks.length} block(s)`,
  );
  return blocks;
}

/* -------------------------------------------------------------------------- */
/* Thin carousel                                                              */
/* -------------------------------------------------------------------------- */

function getUniqueThinSlides(component) {
  let slides = [...component.querySelectorAll(
    '.owl-item:not(.cloned) .owlcarousal-slide',
  )];

  if (!slides.length) {
    slides = [...component.querySelectorAll('.owlcarousal-slide')];
  }

  const unique = [];
  const seen = new Set();

  slides.forEach((slide) => {
    const imageURL = bestImageURL(slide.querySelector('img.slider-img'));
    const href = slide.querySelector('a[href]')?.getAttribute('href') || '';
    const analyticsID = slide.getAttribute('data-analyticsidentifier') || '';
    const key = [analyticsID, imageURL, href].join('|');

    if (key && !seen.has(key)) {
      seen.add(key);
      unique.push(slide);
    }
  });

  console.log(`Unique Thin Carousel slides found: ${unique.length}`);
  return unique;
}

function createThinCarouselBlock(document, component) {
  const rows = getUniqueThinSlides(component).map((slide) => {
    const analyticsID = slide.getAttribute('data-analyticsidentifier') || '';
    const label = titleCaseIdentifier(analyticsID) || 'Promotional banner';
    const sourceLink = slide.querySelector('a[href]');
    const image = createImage(
      document,
      bestImageURL(slide.querySelector('img.slider-img')),
      label,
    );
    const content = [];

    const heading = document.createElement('h3');
    heading.textContent = label;
    content.push(heading);

    const link = createLink(
      document,
      sourceLink?.getAttribute('href'),
      cleanText(sourceLink?.textContent) || label,
    );
    if (link) content.push(link);

    return [image || '', content];
  });

  if (!rows.length) return null;

  return WebImporter.Blocks.createBlock(document, {
    name: 'Thin Carousel',
    cells: rows,
  });
}

/* -------------------------------------------------------------------------- */
/* Video family                                                               */
/* -------------------------------------------------------------------------- */

function getVideoComponentType(component) {
  const details = component.querySelector('.track-video-section');
  const declaredType = cleanText(details?.getAttribute('data-type')).toLowerCase();
  const hasPlayableLink = Boolean(component.querySelector('a.track-videos[href]'));
  return declaredType === 'video' || hasPlayableLink ? 'video' : 'feature';
}

function responsiveComponentImageURL(component) {
  return bestImageURL(component.querySelector('img.em-img'));
}

function createPlayableVideoBlock(document, component) {
  const sourceLink = component.querySelector('a.track-videos[href]');
  if (!sourceLink) return null;

  let videoURL = absoluteURL(sourceLink.getAttribute('href'));
  try {
    const parsed = new URL(videoURL);
    parsed.searchParams.delete('autoplay');
    videoURL = parsed.href;
  } catch (error) {
    console.warn('Unable to normalize video URL:', videoURL);
  }

  const title = cleanText(component.querySelector('.video-title-large')?.textContent)
    || 'Featured Video';
  const content = [];
  const heading = document.createElement('h3');
  heading.textContent = title;
  content.push(heading);

  const description = cloneRichContent(
    document,
    component.querySelector('.track-video-title'),
  );
  if (description) content.push(description);

  const link = createLink(document, videoURL, 'Watch Video');
  if (link) content.push(link);

  const image = createImage(
    document,
    responsiveComponentImageURL(component),
    `${title} thumbnail`,
  );

  return WebImporter.Blocks.createBlock(document, {
    name: 'Video',
    cells: [[image || ''], [content]],
  });
}

function createFeatureVariantBlock(document, component) {
  const title = cleanText(component.querySelector('.video-title-large')?.textContent);
  const content = [];

  if (title) {
    const heading = document.createElement('h2');
    heading.textContent = title;
    content.push(heading);
  }

  const description = cloneRichContent(
    document,
    component.querySelector('.track-video-title'),
  );
  if (description) content.push(description);

  const sourceCTA = component.querySelector('.link-box a[href]');
  const link = createLink(
    document,
    sourceCTA?.getAttribute('href'),
    sourceCTA?.textContent,
  );
  if (link) content.push(link);

  const image = createImage(
    document,
    responsiveComponentImageURL(component),
    title || 'Feature image',
  );

  if (!image && !content.length) return null;

  return WebImporter.Blocks.createBlock(document, {
    name: 'Feature',
    cells: [[image || '', content]],
  });
}

function createVideoFamilyBlock(document, component) {
  return getVideoComponentType(component) === 'video'
    ? createPlayableVideoBlock(document, component)
    : createFeatureVariantBlock(document, component);
}

/* -------------------------------------------------------------------------- */
/* Article feature-card group                                                 */
/* -------------------------------------------------------------------------- */

function isArticleFeatureCard(component) {
  return Boolean(component.querySelector('.hp-main-box[data-type="article"]'));
}

function getArticleCardGroup(component) {
  return component.closest('.row') || component.parentElement;
}

function getArticleCards(group) {
  return [...group.querySelectorAll('.featurecards.section')]
    .filter((component) => isArticleFeatureCard(component));
}

function createArticleCardsBlock(document, group) {
  const rows = getArticleCards(group).map((component) => {
    const card = component.querySelector('.hp-main-box[data-type="article"]');
    const category = cleanText(card.querySelector('.info-title')?.textContent);
    const title = cleanText(card.querySelector('.em-title')?.textContent);
    const sourceImage = card.querySelector('img.em-img');
    const image = createImage(
      document,
      bestImageURL(sourceImage),
      sourceImage?.getAttribute('alt') || title || category,
    );
    const content = [];

    if (category) {
      const paragraph = document.createElement('p');
      const strong = document.createElement('strong');
      strong.textContent = category;
      paragraph.append(strong);
      content.push(paragraph);
    }

    if (title) {
      const heading = document.createElement('h3');
      heading.textContent = title;
      content.push(heading);
    }

    const sourceLink = card.querySelector('.em-cta[href]') || card.querySelector('a[href]');
    const link = createLink(
      document,
      sourceLink?.getAttribute('href'),
      cleanText(sourceLink?.textContent) || 'Read more',
    );
    if (link) content.push(link);

    return [image || '', content];
  }).filter((row) => row[0] || row[1].length);

  if (!rows.length) return null;

  return WebImporter.Blocks.createBlock(document, {
    name: 'Cards',
    cells: rows,
  });
}

/* -------------------------------------------------------------------------- */
/* Multiple link block                                                        */
/* -------------------------------------------------------------------------- */

function createMultipleLinkBlock(document, component) {
  const rows = [];
  const headingText = cleanText(component.querySelector('.mf-header')?.textContent);

  if (headingText) {
    const heading = document.createElement('h2');
    heading.textContent = headingText;
    rows.push([heading]);
  }

  component.querySelectorAll('.mf-list-item').forEach((item) => {
    const sourceLink = item.querySelector('.mf-list-item-text a[href]');
    if (!sourceLink) return;

    const title = cleanText(sourceLink.textContent);
    const sourceImage = item.querySelector('img.mf-list-icon');
    const image = createImage(
      document,
      bestImageURL(sourceImage),
      sourceImage?.getAttribute('alt') || title,
    );
    const content = [];

    if (title) {
      const heading = document.createElement('h3');
      heading.textContent = title;
      content.push(heading);
    }

    const link = createLink(
      document,
      sourceLink.getAttribute('href'),
      'Read more',
    );
    if (link) content.push(link);

    rows.push([image || '', content]);
  });

  const sourceCTA = component.querySelector('.link-box a[href]');
  const mainCTA = createLink(
    document,
    sourceCTA?.getAttribute('href'),
    sourceCTA?.textContent,
  );
  if (mainCTA) rows.push([[mainCTA]]);

  if (!rows.length) return null;

  return WebImporter.Blocks.createBlock(document, {
    name: 'Link List',
    cells: rows,
  });
}

/* -------------------------------------------------------------------------- */
/* Icon slider                                                                */
/* -------------------------------------------------------------------------- */

function getUniqueIconItems(component) {
  let items = [...component.querySelectorAll(
    '.owl-item:not(.cloned) > a.iconsider-large-a',
  )];

  if (!items.length) {
    items = [...component.querySelectorAll('a.iconsider-large-a')];
  }

  const unique = [];
  const seen = new Set();

  items.forEach((item) => {
    const title = cleanText(item.querySelector('.iconsider-title')?.textContent);
    const description = cleanText(item.querySelector('.iconsider-dec')?.textContent);
    const imageURL = bestImageURL(item.querySelector('.iconsider-large-img img'));
    const href = item.getAttribute('href') || '';
    const key = [title, description, imageURL, href].join('|');

    if (key && !seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  });

  return unique;
}

function createIconSliderBlock(document, component) {
  const rows = [];
  const componentHeading = cleanText(
    component.querySelector('.icon-slider-smallmain')?.textContent,
  );

  if (componentHeading) {
    const heading = document.createElement('h2');
    heading.textContent = componentHeading;
    rows.push([heading]);
  }

  getUniqueIconItems(component).forEach((item) => {
    const title = cleanText(item.querySelector('.iconsider-title')?.textContent);
    const description = cleanText(item.querySelector('.iconsider-dec')?.textContent);
    const sourceImage = item.querySelector('.iconsider-large-img img');
    const sourceAlt = cleanText(sourceImage?.getAttribute('alt'));
    const image = createImage(
      document,
      bestImageURL(sourceImage),
      sourceAlt && !/^img\d*$/i.test(sourceAlt) ? sourceAlt : title,
    );
    const content = [];

    if (title) {
      const heading = document.createElement('h3');
      heading.textContent = title;
      content.push(heading);
    }

    if (description) {
      const paragraph = document.createElement('p');
      paragraph.textContent = description;
      content.push(paragraph);
    }

    const link = createLink(document, item.getAttribute('href'), title || 'Learn more');
    if (link) content.push(link);

    rows.push([image || '', content]);
  });

  if (!rows.length) return null;

  return WebImporter.Blocks.createBlock(document, {
    name: 'Icon Slider',
    cells: rows,
  });
}

/* -------------------------------------------------------------------------- */
/* Success / help modal                                                       */
/* -------------------------------------------------------------------------- */

function getModalTitle(component) {
  return cleanText(
    component.querySelector(
      '.modal-title, .success-modal-title, .get-help-title, h1, h2, h3, h4',
    )?.textContent,
  ) || 'Help';
}

function createModalBlock(document, component, instanceNumber) {
  const content = [];
  const title = getModalTitle(component);
  const heading = document.createElement('h2');
  heading.textContent = title;
  content.push(heading);

  const sourceBody = component.querySelector(
    '.modal-body, .success-modal-body, .get-help-content, .modal-content',
  );
  const body = cloneRichContent(document, sourceBody);
  if (body) {
    body.querySelectorAll('form, input, select, textarea, button, .close')
      .forEach((node) => node.remove());
    if (cleanText(body.textContent)) content.push(body);
  }

  const actions = [];
  component.querySelectorAll(
    '.modal-footer a[href], .modal-body a[href], .success-modal a[href], a.btn[href]',
  ).forEach((sourceLink) => {
    const label = cleanText(sourceLink.textContent);
    const href = sourceLink.getAttribute('href');
    if (!label || !href) return;
    const link = createLink(document, href, label);
    if (link) actions.push(link);
  });
  content.push(...actions);

  if (content.length === 1 && !sourceBody) {
    console.warn(`Modal ${instanceNumber} has no usable body content.`);
  }

  return WebImporter.Blocks.createBlock(document, {
    name: 'Modal',
    cells: [[content]],
  });
}

/* -------------------------------------------------------------------------- */
/* Ordered page dispatcher                                                    */
/* -------------------------------------------------------------------------- */

function getTopLevelKnownComponents(sourceRoot) {
  return [...sourceRoot.querySelectorAll(COMPONENT_SELECTOR)]
    .filter((component) => {
      const ancestor = component.parentElement?.closest(COMPONENT_SELECTOR);
      return !ancestor;
    });
}

function transformPageInSourceOrder(document, sourceRoot) {
  const output = document.createElement('main');
  const processedRandomGroups = new Set();
  const processedArticleGroups = new Set();

  getTopLevelKnownComponents(sourceRoot).forEach((component) => {
    if (component.matches('.text.section')) {
      transformTextComponent(document, component)
        .forEach((node) => output.append(node));
      return;
    }

    if (component.matches('.heroslider.section')) {
      const block = createHeroCarouselBlock(document, component);
      if (block) output.append(block);
      return;
    }

    if (component.matches('.featureCardRandomLogic.section')) {
      const group = getRandomCardGroup(component);
      if (!group || processedRandomGroups.has(group)) return;
      processedRandomGroups.add(group);
      createRandomFeatureCardBlocks(document, group, 3)
        .forEach((block) => output.append(block));
      return;
    }

    if (component.matches('.thincarousalbanner.section')) {
      const block = createThinCarouselBlock(document, component);
      if (block) output.append(block);
      return;
    }

    if (component.matches('.video.section')) {
      const block = createVideoFamilyBlock(document, component);
      if (block) output.append(block);
      return;
    }

    if (component.matches('.featurecards.section')) {
      if (!isArticleFeatureCard(component)) return;
      const group = getArticleCardGroup(component);
      if (!group || processedArticleGroups.has(group)) return;
      processedArticleGroups.add(group);
      const block = createArticleCardsBlock(document, group);
      if (block) output.append(block);
      return;
    }

    if (component.matches('.multiplelinkblock.section')) {
      const block = createMultipleLinkBlock(document, component);
      if (block) output.append(block);
      return;
    }

    if (component.matches('.iconslider.section')) {
      const block = createIconSliderBlock(document, component);
      if (block) output.append(block);
      return;
    }

    if (component.matches(
      '.modal.overlay-currentnode.success-modal.get-help-popup[class*="form-success-modal-"]',
    )) {
      const block = createModalBlock(document, component, output.children.length + 1);
      if (block) output.append(block);
    }
  });

  return output;
}

export default {
  transformDOM: ({ document }) => {
    const sourceRoot = document.querySelector('main') || document.body;

    if (!sourceRoot) {
      throw new Error('No main element or document body was found.');
    }

    const output = transformPageInSourceOrder(document, sourceRoot);
    output.append(createMetadataBlock(document));
    return output;
  },

  generateDocumentPath: ({ params, url }) => {
    const sourceURL = new URL(params?.originalURL || url);
    const path = sourceURL.pathname
      .replace(/\.html$/i, '')
      .replace(/\/+$/, '');

    return WebImporter.FileUtils.sanitizePath(path || '/index');
  },
};