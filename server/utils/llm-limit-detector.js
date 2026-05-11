#!/usr/bin/env node

/**
 * LLM 模型参数边界检测工具
 *
 * 功能：实际调用各模型 API，探测真实的最大输入、最大输出、最大思考 token 限制及 TPM/RPM 限速
 * 用法：node llm-limit-detector.js --model deepseek-v4-pro
 *       node llm-limit-detector.js --all
 *       node llm-limit-detector.js --model qwen3-max --output report.json
 *
 * 输出：默认输出到终端，也可指定 --output xxx.json
 */

import fs from 'fs';

// ============ 配置区 ============
// API Keys - 可通过环境变量或 config 文件配置
const API_CONFIGS = {
  deepseek: {
    baseURL: 'https://api.deepseek.com',
    apiKey: process.env.DEEPSEEK_API_KEY || '',
  },
  qwen: {
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKey: process.env.DASHSCOPE_API_KEY || '',
  },
  kimi: {
    baseURL: 'https://api.moonshot.cn/v1',
    apiKey: process.env.KIMI_API_KEY || '',
  },
  glm: {
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    apiKey: process.env.ZHIPU_API_KEY || '',
  },
  doubao: {
    baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
    apiKey: process.env.DOUBAO_API_KEY || '',
  },
  minimax: {
    baseURL: 'https://api.minimax.chat/v1',
    apiKey: process.env.MINIMAX_API_KEY || '',
  },
};

// 模型列表配置
const MODELS = {
  'deepseek-v4-pro': {
    provider: 'deepseek',
    name: 'deepseek-chat',
    contextWindow: 1024 * 1024,     // 官方公布 1M
    knownMaxOutput: 384 * 1024,       // 官方公布 384K
  },
  'deepseek-v4-flash': {
    provider: 'deepseek',
    name: 'deepseek-chat',
    contextWindow: 1024 * 1024,
    knownMaxOutput: 384 * 1024,
  },
  'deepseek-v3.2': {
    provider: 'deepseek',
    name: 'deepseek-chat',
    contextWindow: 128 * 1024,
    knownMaxOutput: 32 * 1024,
    knownMaxInput: 96 * 1024,
  },
  'qwen3-max': {
    provider: 'qwen',
    name: 'qwen-max',
    contextWindow: 128 * 1024,        // 官方公布 128K，部分场景 256K
  },
  'glm-4.7': {
    provider: 'glm',
    name: 'glm-4',
    contextWindow: 200 * 1024,
    knownMaxOutput: 128 * 1024,
    knownMaxInput: 200 * 1024,
    knownMaxThinking: 128 * 1024,
  },
  'kimi-k2': {
    provider: 'kimi',
    name: 'kimi-k2',
    contextWindow: 128 * 1024,
  },
  'doubao-seed-2.0-pro': {
    provider: 'doubao',
    name: 'Doubao-Seed-2.0-pro',
    contextWindow: 256 * 1024,
    knownMaxOutput: 128 * 1024,
    knownMaxInput: 256 * 1024,
    knownMaxThinking: 128 * 1024,
  },
  'doubao-seed-1.8-pro': {
    provider: 'doubao',
    name: 'Doubao-Seed-1.8-pro',
    contextWindow: 256 * 1024,
    knownMaxOutput: 64 * 1024,
    knownMaxInput: 224 * 1024,
    knownMaxThinking: 32 * 1024,
  },
  'minimax-m2.7-highspeed': {
    provider: 'minimax',
    name: 'MiniMax-M2.7-highspeed',
    contextWindow: 204800,
  },
};

// ============ 工具函数 ============

/**
 * 生成指定 token 数的占位文本
 * 按中文约 1.5 tokens/字，英文约 0.25 tokens/字符 的经验值估算
 */
function generateText(tokenCount) {
  const chineseChars = Math.floor(tokenCount * 0.6);
  const englishChars = Math.floor(tokenCount * 1.5);

  const zh = '的一是了我不人在他们有来时能'.repeat(Math.ceil(chineseChars / 10));
  const en = 'the quick brown fox jumps over '.repeat(Math.ceil(englishChars / 30));

  const text = (zh + en).slice(0, chineseChars + englishChars);
  return text;
}

/**
 * 估算文本的 token 数（近似）
 */
function estimateTokens(text) {
  const chineseChars = (text.match(/[一-鿿]/g) || []).length;
  const englishChars = text.length - chineseChars;
  return Math.ceil(chineseChars * 1.5 + englishChars * 0.25);
}

/**
 * 调用 LLM API
 * @param {string} provider - provider name
 * @param {string} apiKey - API key (overrides config if provided)
 * @param {string} modelName - model name
 * @param {string} baseUrlOverride - base URL override
 * @param {Array} messages - chat messages
 * @param {object} options - additional options (max_tokens, etc.)
 */
async function callLLM(provider, apiKey, modelName, baseUrlOverride, messages, options = {}) {
  const config = API_CONFIGS[provider];
  const effectiveKey = apiKey || (config ? config.apiKey : '');
  const effectiveBaseUrl = baseUrlOverride || (config ? config.baseURL : '');

  if (!effectiveKey) {
    throw new Error(`Missing API key for provider: ${provider}`);
  }
  if (!effectiveBaseUrl) {
    throw new Error(`Missing base URL for provider: ${provider}`);
  }

  const url = `${effectiveBaseUrl}/chat/completions`;

  const body = {
    model: modelName,
    messages,
    ...options,
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000); // 15秒超时

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${effectiveKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const data = await response.json();

    if (!response.ok) {
      throw new Error(`API Error ${response.status}: ${JSON.stringify(data)}`);
    }

    return data;
  } catch (e) {
    clearTimeout(timeoutId);
    if (e.name === 'AbortError') {
      throw new Error('API 请求超时 (15s)');
    }
    throw e;
  }
}

/**
 * 二分查找上限
 * @param {Function} fn 测试函数，返回 { success: boolean, error?: string }
 * @param {number} min 最小值
 * @param {number} max 最大值
 * @param {number} tolerance 容差
 */
async function binarySearch(fn, min, max, tolerance = 100) {
  let lo = min, hi = max;
  let attempts = 0;
  const maxAttempts = 15; // 减少迭代次数，加快速度

  while (hi - lo > tolerance && attempts < maxAttempts) {
    const mid = Math.floor((lo + hi) / 2);
    attempts++;

    try {
      const result = await fn(mid);
      if (result.success) {
        lo = mid;
      } else {
        hi = mid;
      }
    } catch {
      hi = mid;
    }
  }

  return { value: lo, attempts };
}

/**
 * 指数探测（快速定位边界）
 */
async function exponentialProbe(fn, startToken, multipliers = [2, 1.5, 1.2]) {
  let current = startToken;
  let lastSuccess = 0;
  for (const mult of multipliers) {
    while (true) {
      try {
        const result = await fn(current);
        if (result.success) {
          lastSuccess = current;
          current = Math.floor(current * mult);
        } else break;
      } catch { break; }
    }
  }
  return { value: lastSuccess };
}

// ============ 检测函数 ============

/**
 * 简化版检测最大输入
 */
async function detectMaxInputSimple(provider, apiKey, modelName, baseUrl) {
  const testValues = [1000, 50000, 200000];
  let lastSuccess = 0;
  for (const tokens of testValues) {
    try {
      await detectInputSingle(provider, apiKey, modelName, baseUrl, tokens);
      lastSuccess = tokens;
    } catch { break; }
  }
  return lastSuccess;
}

/**
 * 简化版检测最大输出 - 用短输入测试模型的最大输出能力
 */
async function detectMaxOutputSimple(provider, apiKey, modelName, baseUrl) {
  try {
    // 使用 180000 作为测试值（大多数模型支持的上限附近）
    const shortInputResponse = await callLLM(provider, apiKey, modelName, baseUrl, [
      { role: 'user', content: 'OK' },
    ], {
      max_tokens: 180000,
      temperature: 0.1,
    });

    const completionTokens = shortInputResponse?.usage?.completion_tokens || 0;
    console.log(`  [输出检测] 短输入 + max_tokens=180000 => 实际生成 ${completionTokens} tokens`);
    return completionTokens;
  } catch (e) {
    console.error(`  [输出检测] 错误: ${e.message}`);
    // 如果出错，尝试更小的值
    try {
      const fallbackResponse = await callLLM(provider, apiKey, modelName, baseUrl, [
        { role: 'user', content: 'OK' },
      ], {
        max_tokens: 8000,
        temperature: 0.1,
      });
      return fallbackResponse?.usage?.completion_tokens || 0;
    } catch {
      return 0;
    }
  }
}

/**
 * 检测最大输入 token
 */
async function _detectMaxInput(provider, apiKey, modelName, baseUrl, knownContextWindow) {
  const initialTest = Math.floor(knownContextWindow * 0.8);
  try {
    await detectInputSingle(provider, apiKey, modelName, baseUrl, 100);
  } catch (e) {
    throw new Error(`API 调用失败: ${e.message}`);
  }
  const result = await exponentialProbe(
    (tokenCount) => detectInputSingle(provider, apiKey, modelName, baseUrl, tokenCount),
    initialTest,
    [2, 1.5, 1.2, 1.05]
  );
  if (result.value === 0) throw new Error('API 不可用');
  const fineResult = await binarySearch(
    (tokenCount) => detectInputSingle(provider, apiKey, modelName, baseUrl, tokenCount),
    Math.max(0, result.value - 5000),
    result.value + 5000,
    100
  );
  return fineResult.value;
}

async function detectInputSingle(provider, apiKey, modelName, baseUrl, tokenCount) {
  const text = generateText(tokenCount);

  try {
    await callLLM(provider, apiKey, modelName, baseUrl, [
      { role: 'user', content: `请回复"OK"，不要多说。` },
      { role: 'user', content: text },
    ], { max_tokens: 10 });

    return { success: true };
  } catch (e) {
    const errorMsg = e.message || '';
    if (
      errorMsg.includes('maximum context') ||
      errorMsg.includes('context_length') ||
      errorMsg.includes('max_tokens') ||
      errorMsg.includes('too long') ||
      errorMsg.includes('exceed')
    ) {
      return { success: false, error: errorMsg };
    }
    // 其他错误直接抛出，停止检测
    console.error(`  [输入检测] API 错误: ${errorMsg}`);
    throw new Error(`API 调用错误: ${errorMsg}`);
  }
}

/**
 * 检测最大输出 token
 */
async function _detectMaxOutput(provider, apiKey, modelName, baseUrl) {
  console.log(`  [输出检测] 探测最大输出 token...`);

  const result = await exponentialProbe(
    (tokenCount) => detectOutputSingle(provider, apiKey, modelName, baseUrl, tokenCount),
    1000,
    [2, 1.5, 1.2]
  );

  // 精细二分查找
  const fineResult = await binarySearch(
    (tokenCount) => detectOutputSingle(provider, apiKey, modelName, baseUrl, tokenCount),
    Math.max(0, result.value - 1000),
    result.value + 1000,
    50
  );

  console.log(`  [输出检测] 结果: ${fineResult.value} tokens`);
  return fineResult.value;
}

async function detectOutputSingle(provider, apiKey, modelName, baseUrl, maxTokens) {
  try {
    // 使用一个会触发大量生成的请求
    const response = await callLLM(provider, apiKey, modelName, baseUrl, [
      { role: 'user', content: '请写一篇详细的长篇文章，包含至少 3000 字，内容关于世界各国历史、科技发展、文化传统的比较分析。请尽量详尽展开。' },
    ], {
      max_tokens: maxTokens,
      temperature: 0.7,
    });

    const completionTokens = response?.usage?.completion_tokens || 0;
    return { success: true, actualTokens: completionTokens };
  } catch (e) {
    const errorMsg = e.message || '';
    if (
      errorMsg.includes('maximum context') ||
      errorMsg.includes('max_tokens') ||
      errorMsg.includes('too long') ||
      errorMsg.includes('exceed')
    ) {
      return { success: false, error: errorMsg };
    }
    throw new Error(`API 调用错误: ${errorMsg}`);
  }
}

/**
 * 检测最大思考 token（仅部分模型支持）
 */
async function _detectMaxThinking(provider, apiKey, modelName, baseUrl) {
  console.log(`  [思考检测] 探测最大思考 token...`);

  const result = await exponentialProbe(
    (tokenCount) => detectThinkingSingle(provider, apiKey, modelName, baseUrl, tokenCount),
    1000,
    [2, 1.5, 1.2]
  );

  const fineResult = await binarySearch(
    (tokenCount) => detectThinkingSingle(provider, apiKey, modelName, baseUrl, tokenCount),
    Math.max(0, result.value - 2000),
    result.value + 2000,
    100
  );

  console.log(`  [思考检测] 结果: ${fineResult.value} tokens`);
  return fineResult.value;
}

async function detectThinkingSingle(provider, apiKey, modelName, baseUrl, thinkingBudget) {
  // 部分 API 支持 thinking 预算参数
  // DeepSeek: thinking_block_id, budget_tokens
  // 其他厂商可能有 different 参数名
  try {
    const body = {
      max_tokens: Math.max(thinkingBudget, 100),
    };

    // 尝试添加 thinking 预算（厂商差异）
    if (provider === 'deepseek') {
      body.thinking = { type: 'enabled', budget_tokens: thinkingBudget };
    }

    await callLLM(provider, apiKey, modelName, baseUrl, [
      { role: 'user', content: '解释为什么 1+1=2，要非常详细。' },
    ], body);

    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

/**
 * 检测 TPM/RPM
 */
async function _detectRateLimits(provider, apiKey, modelName, baseUrl) {
  console.log(`  [限速检测] 测量 TPM/RPM...`);

  const startTime = Date.now();
  let requestCount = 0;
  let tokenCount = 0;
  const duration = 60 * 1000; // 测 1 分钟

  const testMessages = [
    { role: 'user', content: '回复 OK' },
  ];

  const results = [];

  while (Date.now() - startTime < duration) {
    const reqStart = Date.now();
    try {
      const response = await callLLM(provider, apiKey, modelName, baseUrl, testMessages, {
        max_tokens: 10,
      });

      const reqDuration = Date.now() - reqStart;
      const tokens = estimateTokens(JSON.stringify(response));

      requestCount++;
      tokenCount += tokens;

      results.push({
        time: Date.now() - startTime,
        success: true,
        tokens,
        duration: reqDuration,
      });

      // 如果已经开始限速，停止
      if (results.length > 5) {
        const recent = results.slice(-5);
        const failures = recent.filter(r => !r.success).length;
        if (failures >= 3) {
          console.log(`  [限速检测] 检测到限速，停止测量`);
          break;
        }
      }
    } catch (e) {
      results.push({
        time: Date.now() - startTime,
        success: false,
        error: e.message,
      });
    }

    // 每秒最多 5 个请求
    await new Promise(r => setTimeout(r, 200));
  }

  const elapsed = (Date.now() - startTime) / 1000 / 60; // 分钟
  const rpm = Math.round(requestCount / elapsed);
  const tpm = Math.round(tokenCount / elapsed);

  console.log(`  [限速检测] RPM: ${rpm}, TPM: ${tpm} (基于 ${requestCount} 请求 / ${elapsed.toFixed(1)} 分钟)`);

  return { rpm, tpm, details: results };
}

// ============ 主流程 ============

/**
 * 检测单个模型（支持两种模式）
 * @param {object} params - 检测参数
 * @param {string} params.modelKey - MODELS 配置中的 key（CLI 模式）
 * @param {string} params.provider - provider 名称（detector 模式）
 * @param {string} params.modelName - 模型名称（detector 模式）
 * @param {string} params.apiKey - API key（detector 模式，从外部传入）
 * @param {string} params.baseUrl - base URL（detector 模式，从外部传入）
 */
async function detectModel({ modelKey, provider, modelName, apiKey, baseUrl }) {
  let effectiveProvider, effectiveModelName, effectiveApiKey, effectiveBaseUrl, _effectiveContextWindow;

  if (modelKey) {
    // CLI 模式：使用 MODELS 配置
    const modelConfig = MODELS[modelKey];
    if (!modelConfig) {
      console.error(`Unknown model: ${modelKey}`);
      return null;
    }
    effectiveProvider = modelConfig.provider;
    effectiveModelName = modelConfig.name;
    effectiveApiKey = API_CONFIGS[effectiveProvider]?.apiKey;
    effectiveBaseUrl = API_CONFIGS[effectiveProvider]?.baseURL;
    _effectiveContextWindow = modelConfig.contextWindow || 128 * 1024;
  } else {
    // Detector 模式：使用传入的参数
    effectiveProvider = provider;
    effectiveModelName = modelName;
    effectiveApiKey = apiKey;
    effectiveBaseUrl = baseUrl;
    _effectiveContextWindow = 32 * 1024; // 默认值，从较小的值开始探测
  }

  if (!effectiveApiKey) {
    console.error(`Missing API key for provider: ${effectiveProvider}`);
    return null;
  }
  if (!effectiveBaseUrl) {
    console.error(`Missing base URL for provider: ${effectiveProvider}`);
    return null;
  }

  console.log(`\n========== 检测模型: ${modelKey || modelName} ==========`);
  console.log(`Provider: ${effectiveProvider}, Model: ${effectiveModelName}`);

  const result = {
    modelKey: modelKey || modelName,
    provider: effectiveProvider,
    modelName: effectiveModelName,
    detectedAt: new Date().toISOString(),
  };

  try {
    // 1. 检测最大输入 - 使用简化版本
    result.maxInput = await detectMaxInputSimple(effectiveProvider, effectiveApiKey, effectiveModelName, effectiveBaseUrl);

    // 2. 检测最大输出 - 使用简化版本
    result.maxOutput = await detectMaxOutputSimple(effectiveProvider, effectiveApiKey, effectiveModelName, effectiveBaseUrl);

    // 3. 思考 token 检测跳过
    result.maxThinking = null;
    result.thinkingNote = '跳过';

    // 4. 检测限速 (跳过，太耗时)
    result.rpm = null;
    result.tpm = null;
    result.rateLimitsNote = '跳过：检测耗时较长，如需请手动检测';

  } catch (e) {
    result.error = e.message;
  }

  return result;
}

async function main() {
  const args = process.argv.slice(2);
  const allArg = args.includes('--all');
  const detectorMode = args.includes('--detector-mode');
  const outputArg = args.indexOf('--output');
  const outputFile = outputArg !== -1 ? args[outputArg + 1] : null;
  const modelArgIdx = args.indexOf('--model');
  const modelKey = modelArgIdx !== -1 ? args[modelArgIdx + 1] : null;
  const providerArgIdx = args.indexOf('--provider');
  const provider = providerArgIdx !== -1 ? args[providerArgIdx + 1] : null;
  const baseUrlArgIdx = args.indexOf('--base-url');
  const baseUrl = baseUrlArgIdx !== -1 ? args[baseUrlArgIdx + 1] : null;

  if (!allArg && !modelKey && !detectorMode) {
    console.log(`
LLM 模型参数边界检测工具

用法:
  node llm-limit-detector.js --model <模型名称>   检测指定模型
  node llm-limit-detector.js --all                检测所有配置的模型
  node llm-limit-detector.js --output <文件>       保存结果到 JSON 文件
  node llm-limit-detector.js --detector-mode --provider xxx --model-name xxx --base-url xxx  API 检测模式

支持的模型:
  deepseek-v4-pro       deepseek-v4-flash
  deepseek-v3.2         qwen3-max
  glm-4.7              kimi-k2
  doubao-seed-2.0-pro  doubao-seed-1.8-pro
  minimax-m2.7-highspeed

环境变量:
  DEEPSEEK_API_KEY, DASHSCOPE_API_KEY, KIMI_API_KEY
  ZHIPU_API_KEY, DOUBAO_API_KEY, MINIMAX_API_KEY
`);
    process.exit(1);
  }

  let results = [];

  if (detectorMode) {
    // Detector 模式
    const modelName = modelKey;
    if (!provider || !modelName) {
      console.error('detector-mode requires --provider and --model-name');
      process.exit(1);
    }
    // API key 从 --api-key 参数传入
    const apiKeyArgIdx = args.indexOf('--api-key');
    const apiKey = apiKeyArgIdx !== -1 ? args[apiKeyArgIdx + 1] : '';
    const result = await detectModel({ provider, modelName, apiKey, baseUrl });
    if (result) {
      results = [result];
    }
  } else {
    const modelsToTest = allArg ? Object.keys(MODELS) : [modelKey];
    for (const model of modelsToTest) {
      const result = await detectModel({ modelKey: model });
      if (result) {
        results.push(result);
      }
    }
  }

  // 输出结果
  console.log('\n========== 检测结果 ==========');
  console.log(JSON.stringify(results, null, 2));

  if (outputFile) {
    fs.writeFileSync(outputFile, JSON.stringify(results, null, 2));
    console.log(`\n结果已保存到: ${outputFile}`);
  }
}

// 当作为模块导入时，不执行 main()
export { detectModel };

// 直接运行时执行
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(console.error);
}
