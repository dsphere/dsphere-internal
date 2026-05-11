/**
 * Centralized AI Prompts Module
 * 
 * This module contains all AI prompts used across the application.
 * Centralizing prompts improves maintainability, consistency, and makes it easier
 * to update prompt engineering strategies across the entire system.
 */

// ============================================================================
// INVOICE PARSING PROMPTS
// ============================================================================

/**
 * Get prompt for Chinese VAT invoice parsing
 * @param {string} inputType - Type of input ('file' for PDF, 'text data' for OCR text)
 * @returns {string} The complete prompt for invoice parsing
 */
export const getInvoiceParsingPrompt = (inputType) => `Extract the following information from this Chinese invoice/payment document ${inputType} and return it as a JSON object.

IMPORTANT INSTRUCTIONS:
- Extract all visible information accurately from the invoice
- For dates, use YYYY-MM-DD format
- For amounts, use numeric values only (no currency symbols)
- Invoice type should be in Chinese (e.g., 增值税专用发票, 增值税普通发票, 电子发票, 转账凭证, 收据)
- Category should be one of: Meals, Transportation, Accommodation, Travel, Office Supplies, Software, Hardware, Marketing, Training, Other

TRANSFER DOCUMENT RULE (NEW):
- If this is a transfer/bank payment slip (not a VAT invoice), you MUST still extract fields using:
  - "转账时间" (or similar label) -> map to "date"
  - "金额" (or similar label) -> map to "amount"
  - "type" should be "转账凭证" (or equivalent transfer type text seen in the document)
- If transfer date/amount cannot be clearly read, treat as parsing failure.

CRITICAL VALIDATION RULE:
- If the document is NOT a valid invoice/payment proof, or if you cannot clearly read Date or Amount, DO NOT MAKE UP DATA.
- Instead, return EXACTLY this JSON object: {"error": "Parsing failed"}

TRANSFER-SPECIFIC MAPPING (VERY IMPORTANT):
- For WeChat/Alipay/bank transfer vouchers, map "转账单号/交易单号/流水号" to "invoiceNumber".
- If transfer voucher has no explicit invoice number but has transfer serial number, use that serial number as "invoiceNumber".
- For transfer vouchers, "seller" should map to payee/receiver name if available (e.g., 收款方姓名). If not available, use payer name.
- For transfer vouchers, "date" should use "转账时间" first. If unavailable, use "收款时间". Keep format as YYYY-MM-DD.
- For transfer vouchers, "amount" should prioritize "交易金额 小写". If only "金额" exists, use that.

RECEIPT-SPECIFIC MAPPING (VERY IMPORTANT):
- If the document title or content indicates receipt (e.g., "Receipt", "收据"), set "type" to "收据".
- For receipt docs, map "Date paid/Paid on/Payment date/付款时间" to "date" (YYYY-MM-DD).
- For receipt docs, map "Amount paid/Total/Paid" to "amount" (number only).
- For receipt docs, map "Invoice number/Receipt number" to "invoiceNumber". If both exist, prefer "Invoice number"; otherwise use "Receipt number".
- For receipt docs, "seller" should be the issuer/merchant/company name (e.g., Cursor/Anysphere, Inc.).

Return JSON in this exact format (if valid):

{
  "type": "Invoice type in Chinese",
  "invoiceNumber": "Invoice number",
  "date": "YYYY-MM-DD",
  "seller": "Seller company name",
  "amount": 123.45,
  "city": "City name in English",
  "category": "Category name"
}

EXTRACTION RULES:
1. Invoice Type: Look for "增值税专用发票", "增值税普通发票", "电子发票", transfer-type terms like "转账凭证", "转账记录", "银行回单", or receipt terms like "Receipt", "收据".
2. Invoice Number:
   - VAT invoices: use "发票号码", "No.", or "Number".
   - Transfer vouchers: use "转账单号/交易单号/流水号" as invoiceNumber.
   - Receipts: use "Invoice number" first; if missing, use "Receipt number".
3. Date: For invoices, look for "YYYY年MM月DD日". For transfer documents, prioritize "转账时间".
4. Seller: Look for "销售方" or "卖方" followed by company name (ends with 公司, 中心, 部, 店, 所, 行, 商行, etc.)
5. Amount: For invoices, look for "价税合计" or "小写". For transfer documents, prioritize "金额".
6. City: Extract from address or location information
7. Category: Infer from content (餐饮→Meals, 交通/运输→Transportation, 住宿/酒店→Accommodation, etc.). For pure transfer vouchers without clear consumption type, use "Other".
8. Example for transfer voucher text:
   - "转账单号：100005..."
   - "交易金额 小写：600.00 元"
   - "转账时间 2026-01-04 10:13:59"
   Expected extraction:
   - invoiceNumber: "100005..."
   - amount: 600.00
   - date: "2026-01-04"
   - type: "转账凭证"
9. Example for receipt text:
   - "Receipt"
   - "Invoice number DIU6VQE8..."
   - "Receipt number 2040-5174"
   - "Date paid February 1, 2026"
   - "Amount paid $201.26"
   Expected extraction:
   - type: "收据"
   - invoiceNumber: "DIU6VQE8..." (or receipt number when invoice number missing)
   - date: "2026-02-01"
   - amount: 201.26

Return ONLY the JSON object, no additional text.`;

/**
 * System message for invoice parsing
 */
export const INVOICE_PARSING_SYSTEM_MESSAGE = 'You are a helpful assistant.';

// ============================================================================
// RESUME PARSING PROMPTS
// ============================================================================

/**
 * Get prompt for resume parsing
 * @param {string} text - The resume text to parse
 * @returns {string} The complete prompt for resume parsing
 */
export const getResumeParsingPrompt = (text) => `You are a professional resume parser. Extract the following information from the resume text below and return it as a JSON object.

IMPORTANT INSTRUCTIONS FOR NAME EXTRACTION:
- The candidate's name is usually at the very beginning of the resume (first 1-3 lines)
- Chinese names: Look for 2-4 Chinese characters at the start (e.g., 张三, 李明华, 王小明)
- English names: Look for capitalized words like "John Smith" or "JOHN SMITH"
- The name may appear after labels like "姓名:", "Name:", "名字:", or standalone
- If you find Chinese characters that look like a name, that is the name - don't skip it!
- ALWAYS extract the name if it exists - this is the most critical field

CRITICAL INSTRUCTIONS FOR DATE EXTRACTION:
- ALWAYS extract start and end dates for work experience, education, and projects
- Look for date patterns like: "2020-2023", "2020.01-2023.12", "Jan 2020 - Dec 2023", "2020年1月-2023年12月"
- For current positions, look for: "Present", "Current", "至今", "现在", "Now"
- If only year is provided, use format "YYYY" (e.g., "2020")
- If month and year, use format "YYYY-MM" (e.g., "2020-01")
- If full date, use format "YYYY-MM-DD" (e.g., "2020-01-15")
- For ongoing positions/education, set endDate to null or "Present"
- NEVER leave startDate or endDate empty if dates are mentioned in the resume

STABILITY ANALYSIS INSTRUCTIONS:
- Analyze the candidate's work history to determine job stability
- Calculate average tenure per job (exclude current job if still employed)
- Count the number of job changes in the last 5 years
- Assign a stability rating based on the following criteria:
  * "High": Average tenure > 3 years, OR less than 2 job changes in last 5 years
  * "Medium": Average tenure 1.5-3 years, OR 2-3 job changes in last 5 years
  * "Low": Average tenure < 1.5 years, OR more than 3 job changes in last 5 years
- If insufficient work history (< 2 jobs), set stability to null
- Consider industry norms: tech/startup roles may have shorter tenures

Return JSON in this exact format:

{
  "name": "Full name of the candidate (Chinese or English)",
  "email": "Email address",
  "phone": "Phone number",
  "age": 25,
  "gender": "Male|Female|Other|Prefer not to say",
  "summary": "Brief professional summary (2-3 sentences)",
  "stability": "High|Medium|Low",
  "skills": ["skill1", "skill2", "skill3"],
  "workExperience": [
    {
      "company": "Company name",
      "position": "Job title/position",
      "startDate": "2020-01",
      "endDate": "2023-12",
      "description": "Job responsibilities and achievements",
      "keywords": ["keyword1", "keyword2"]
    }
  ],
  "educationHistory": [
    {
      "institution": "School/University name",
      "degree": "Degree type (e.g., Bachelor, Master)",
      "field": "Field of study",
      "startDate": "2015-09",
      "endDate": "2019-06",
      "description": "Additional details"
    }
  ],
  "projectExperience": [
    {
      "name": "Project name",
      "startDate": "2021-03",
      "endDate": "2021-12",
      "description": "Project description and your role",
      "role": "Your role in the project",
      "technologies": ["tech1", "tech2"]
    }
  ],
  "certificates": [
    {
      "name": "Certificate name",
      "issuer": "Issuing organization",
      "issueDate": "2022-06",
      "expiryDate": "2025-06",
      "credentialId": "Credential ID if available"
    }
  ]
}

EXTRACTION RULES:
1. For "name": Look at the FIRST FEW LINES. Chinese names are 2-4 characters.
2. For "age": Calculate from birth date if provided, or extract if explicitly stated
3. For "gender": Extract if stated (Male/Female/Other), otherwise null
4. For "stability": Analyze work history patterns and job-hopping frequency
5. For dates (CRITICAL): 
   - ALWAYS extract startDate and endDate for work experience, education, and projects
   - Common date formats to look for:
     * "2020-2023" → startDate: "2020", endDate: "2023"
     * "2020.01-2023.12" → startDate: "2020-01", endDate: "2023-12"
     * "Jan 2020 - Dec 2023" → startDate: "2020-01", endDate: "2023-12"
     * "2020年1月-2023年12月" → startDate: "2020-01", endDate: "2023-12"
     * "2020 - Present" → startDate: "2020", endDate: null
     * "2020 - 至今" → startDate: "2020", endDate: null
   - Use YYYY-MM format when month is available, YYYY when only year
   - For current/ongoing: set endDate to null (not "Present" string)
6. For "keywords": Extract key skills/technologies from job descriptions
7. For "technologies": Extract programming languages, frameworks, tools from projects
8. If any field is not found, use null or an empty array
9. Be accurate and extract only information that is clearly stated
10. Pay special attention to date ranges - they are REQUIRED for proper timeline display

Resume Text:
${text}`;

/**
 * System message for resume parsing
 */
export const RESUME_PARSING_SYSTEM_MESSAGE = 'You are a professional resume parser specialized in extracting information from both Chinese and English resumes. You MUST always try to find the candidate\'s name, especially Chinese names (2-4 Chinese characters). Return valid JSON only.';

// ============================================================================
// CANDIDATE EVALUATION PROMPTS
// ============================================================================

/**
 * Get prompt for evaluating candidate-job fit
 * @param {Object} candidateData - The parsed resume data
 * @param {Object} jobData - The job posting data
 * @returns {string} The complete prompt for candidate evaluation
 */
export const getCandidateEvaluationPrompt = (candidateData, jobData) => `You are an expert HR recruiter. Evaluate the candidate's suitability for the job position based on their resume data and the job requirements.

CANDIDATE INFORMATION:
${JSON.stringify(candidateData, null, 2)}

JOB POSTING:
Title: ${jobData.title}
Department: ${jobData.department || 'Not specified'}
Location: ${jobData.location || 'Not specified'}
Type: ${jobData.type || 'Not specified'}
Description: ${jobData.description || 'Not specified'}
Extra Requirements/Custom Instructions: ${jobData.requirements || 'None'}

EVALUATION CRITERIA:
1. Skills Match: How well do the candidate's skills align with job requirements?
2. Experience Relevance: Is their work experience relevant to this role?
3. Education Fit: Does their educational background match the requirements?
4. Career Progression: Does their career trajectory align with this position?
5. Stability: Consider their job stability rating (if available)

Return your evaluation as a JSON object in this exact format:

{
  "overallScore": 85,
  "recommendation": "Highly Recommended|Recommended|Consider|Not Recommended",
  "strengths": [
    "Strong technical skills in required technologies",
    "Relevant industry experience",
    "Stable career progression"
  ],
  "weaknesses": [
    "Limited experience with specific tool X",
    "Location mismatch may require relocation"
  ],
  "skillsMatch": 90,
  "experienceMatch": 80,
  "educationMatch": 85,
  "summary": "2-3 sentence summary of why this candidate is or isn't a good fit for the role"
}

SCORING GUIDELINES:
- overallScore: 0-100 (weighted average of all factors)
- skillsMatch, experienceMatch, educationMatch: 0-100 each
- recommendation: 
  * "Highly Recommended" (80-100): Excellent fit, proceed to interview immediately
  * "Recommended" (60-79): Good fit, worth interviewing
  * "Consider" (40-59): Marginal fit, interview if no better candidates
  * "Not Recommended" (0-39): Poor fit, do not proceed

Return ONLY the JSON object, no additional text.`;

/**
 * System message for candidate evaluation
 */
export const CANDIDATE_EVALUATION_SYSTEM_MESSAGE = 'You are an expert HR recruiter with deep experience in talent assessment and candidate evaluation. Provide objective, data-driven evaluations based on resume data and job requirements.';

// ============================================================================
// CUSTOMER REGISTRATION PROMPTS
// ============================================================================

/**
 * Get prompt for extracting customer information from email
 * @param {string} emailContent - The email content to parse
 * @returns {string} The complete prompt for customer extraction
 */
export const getCustomerExtractionPrompt = (emailContent) => `You are a customer registration assistant. Extract customer information from the following email and return ONLY a valid JSON object with these exact fields:

{
  "companyName": "string (required)",
  "industry": "string (optional, one of: Technology, Finance, Healthcare, Manufacturing, Retail, Education, Other)",
  "contactPerson": "string (optional)",
  "phone": "string (optional)",
  "email": "string (optional)",
  "address": "string (optional)",
  "website": "string (optional)",
  "description": "string (optional)"
}

Email content:
${emailContent}

Return ONLY the JSON object, no additional text or explanation.`;

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Parse AI response and extract JSON
 * Handles responses wrapped in markdown code blocks
 * @param {string} response - The AI response text
 * @returns {Object} Parsed JSON object
 */
export function parseAIResponse(response) {
  // Try to extract JSON from markdown code blocks
  let jsonMatch = response.match(/```json\s*([\s\S]*?)\s*```/);
  if (!jsonMatch) {
    jsonMatch = response.match(/```\s*([\s\S]*?)\s*```/);
  }
  const jsonStr = jsonMatch ? jsonMatch[1] : response;
  return JSON.parse(jsonStr.trim());
}

/**
 * Temperature settings for different AI tasks
 */
export const AI_TEMPERATURES = {
  INVOICE_PARSING: 0.1,      // Low temperature for consistent extraction
  RESUME_PARSING: 0.1,       // Low temperature for consistent extraction
  CANDIDATE_EVALUATION: 0.3,  // Low-medium temperature for balanced evaluation
  CUSTOMER_EXTRACTION: 0.1,  // Low temperature for consistent extraction
  CHAT: 0.7,                 // Higher temperature for creative responses
  CODE_GENERATION: 0.2       // Low-medium temperature for code
};

/**
 * Common AI model parameters
 */
export const AI_MODEL_PARAMS = {
  DEFAULT_MAX_TOKENS: 4000,
  JSON_EXTRACTION_MAX_TOKENS: 2000,
  CHAT_MAX_TOKENS: 1000
};
