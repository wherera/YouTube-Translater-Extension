// 插件安装成功时的监听器
chrome.runtime.onInstalled.addListener(() => {
  console.log("YouTube Subtitle Translator extension installed.");
});

// 监听来自 content scripts 的消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // 确保消息是用于翻译的
  if (request.action === 'translate') {
    const { text, sourceLang, targetLang } = request;

    // 构建谷歌翻译 API 的 URL
    const apiUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sourceLang}&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`;

    // 执行 fetch 请求
    fetch(apiUrl)
      .then(response => {
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        return response.json();
      })
      .then(data => {
        // 翻译后的文本位于返回数据的特定位置
        const translatedText = data[0][0][0];
        // 将翻译结果发送回 content script
        sendResponse({ translatedText });
      })
      .catch(error => {
        console.error('Translation API error:', error);
        // 如果出错，发送错误信息
        sendResponse({ error: 'Failed to translate' });
      });

    // 返回 true 表示我们将异步发送响应
    return true;
  }
});
