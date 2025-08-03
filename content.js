// content.js

console.log("YouTube Subtitle Translator content script loaded. (v3)");

// --- 1. 配置 (Configuration) ---
const SUBTITLE_CONTAINER_SELECTOR = '.ytp-caption-window-container';
const SUBTITLE_SEGMENT_SELECTOR = '.ytp-caption-segment';

// --- 2. 全局状态 (Global State) ---
let lastProcessedText = ''; // 保存上一句处理过的文本
let translationContainer = null; // 保存我们自己创建的翻译容器
let debounceTimer = null; // 用于字幕变化防抖的计时器

// --- 3. 核心函数 (Core Functions) ---

/**
 * 调用后台脚本进行文本翻译
 * @param {string} text 需要翻译的文本
 * @returns {Promise<string>} 翻译后的文本
 */
async function translateText(text) {
  // 在测试环境中模拟翻译
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
    console.warn('chrome.runtime.sendMessage is not available. Returning mock translation.');
    return Promise.resolve(`(Mock) ${text}`);
  }

  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(
      {
        action: 'translate',
        text: text,
        sourceLang: 'en',
        targetLang: 'zh-CN'
      },
      (response) => {
        if (chrome.runtime.lastError) {
          return reject(new Error(chrome.runtime.lastError.message));
        }
        if (response.error) {
          return reject(new Error(response.error));
        }
        resolve(response.translatedText);
      }
    );
  });
}

/**
 * 注入我们自定义的CSS样式到页面头部
 */
function injectCustomCSS() {
  const styleId = 'gemini-translator-styles';
  if (document.getElementById(styleId)) {
    return;
  }
  const style = document.createElement('style');
  style.id = styleId;
  style.innerHTML = `
    #gemini-translation-container {
      position: fixed; /* 相对于视窗定位，以避免被父元素影响 */
      display: none;   /* 初始隐藏 */
      text-align: center;
      font-weight: bold;
      color: #FFFFFF;
      text-shadow: 1px 1px 2px black, 0 0 5px black;
      background-color: rgba(0, 0, 0, 0.75);
      padding: 5px 10px;
      border-radius: 5px;
      box-sizing: border-box;
      z-index: 2147483647; /* 使用最高 z-index */
      pointer-events: none; /* 防止它捕获鼠标事件 */
      font-size: 1.8rem; /* 一个合理的默认字号 */
    }
  `;
  document.head.appendChild(style);
}

/**
 * 创建翻译容器并将其附加到 body。
 * 它的位置将由一个观察者动态管理。
 */
function createTranslationContainer() {
  injectCustomCSS(); // 确保样式已注入

  if (document.getElementById('gemini-translation-container')) {
    translationContainer = document.getElementById('gemini-translation-container');
    return;
  }
  
  translationContainer = document.createElement('div');
  translationContainer.id = 'gemini-translation-container';

  // 附加到 body 以避免被YouTube的脚本意外清除
  document.body.appendChild(translationContainer);
  console.log('Translation container created in body.');
}

/**
 * 当字幕文本更新时，此函数被调用（经过防抖处理）。
 */
async function handleSubtitleUpdate() {
  const segments = document.querySelectorAll(SUBTITLE_SEGMENT_SELECTOR);
  const fullText = Array.from(segments).map(s => s.textContent).join(' ').trim();

  if (!translationContainer) return;

  // 如果没有文本，隐藏容器
  if (!fullText) {
    translationContainer.style.display = 'none';
    lastProcessedText = '';
    return;
  }

  // 如果文本没有变化，则不执行任何操作
  if (fullText === lastProcessedText) {
    return;
  }

  lastProcessedText = fullText;
  translationContainer.innerHTML = '...';

  try {
    const translatedText = await translateText(fullText);
    if (translationContainer) {
        translationContainer.textContent = translatedText;
    }
  } catch (error) {
    console.error('Translation failed:', error);
    if (translationContainer) {
        translationContainer.style.display = 'none';
    }
  }
}

/**
 * 带有防抖功能的函数，用于触发翻译逻辑。
 */
const onSubtitleChange = () => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(handleSubtitleUpdate, 250);
};

// --- 4. 观察器 (Observers) ---

/**
 * 用于字幕文本变化的主观察器。
 */
const subtitleObserver = new MutationObserver(onSubtitleChange);

/**
 * 用于定位翻译容器的观察器。
 */
const positionObserver = new ResizeObserver(entries => {
  if (!entries || entries.length === 0 || !translationContainer) {
    return;
  }
  const youtubeContainerRect = entries[0].target.getBoundingClientRect();

  // 如果原生字幕不可见，我们的翻译也应该不可见
  if (youtubeContainerRect.height === 0) {
      translationContainer.style.display = 'none';
      return;
  }
  
  // 仅在有内容时才显示
  if (lastProcessedText) {
      translationContainer.style.display = 'block';
  }

  // 尝试从原生字幕继承字号
  const sampleSegment = entries[0].target.querySelector(SUBTITLE_SEGMENT_SELECTOR);
  if (sampleSegment) {
      const computedStyle = window.getComputedStyle(sampleSegment);
      translationContainer.style.fontSize = computedStyle.fontSize;
  }

  // 根据原生容器的位置来更新我们翻译容器的位置
  translationContainer.style.left = `${youtubeContainerRect.left}px`;
  translationContainer.style.top = `${youtubeContainerRect.bottom + 8}px`; // 在其下方8px处
  translationContainer.style.width = `${youtubeContainerRect.width}px`;
});


/**
 * 等待YouTube字幕容器出现的观察器。
 */
const containerObserver = new MutationObserver((mutations, observer) => {
  const subtitleContainer = document.querySelector(SUBTITLE_CONTAINER_SELECTOR);
  if (subtitleContainer) {
    console.log('Subtitle container found. Initializing...');
    
    createTranslationContainer();
    
    // 开始观察字幕的文本变化
    subtitleObserver.observe(subtitleContainer, {
      childList: true,
      subtree: true,
      characterData: true
    });

    // 开始观察原生字幕容器的位置和大小变化
    positionObserver.observe(subtitleContainer);
    
    // 任务完成，断开这个初始观察器
    observer.disconnect();
    console.log('All observers started.');
  }
});

// --- 5. 初始化 (Initialization) ---

console.log('Setting up observers...');
// 开始观察 body，等待字幕容器出现
containerObserver.observe(document.body, { childList: true, subtree: true });
