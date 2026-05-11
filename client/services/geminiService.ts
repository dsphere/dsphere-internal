// import { GoogleGenAI } from "@google/genai";
// import { Interaction } from "../types";

// const getAIClient = () => {
//   const apiKey = process.env.API_KEY;
//   if (!apiKey) {
//     console.warn("API_KEY not found in environment variables");
//     return null;
//   }
//   return new GoogleGenAI({ apiKey });
// };

// export const generateInteractionSummary = async (details: string): Promise<string> => {
//   const ai = getAIClient();
//   if (!ai) return "AI Service Unavailable";

//   try {
//     const response = await ai.models.generateContent({
//       model: 'gemini-3-flash-preview',
//       contents: `Summarize the following B2B customer interaction into a concise 1-sentence executive summary:\n\n${details}`,
//     });
//     return response.text || "Could not generate summary.";
//   } catch (error) {
//     console.error("Error generating summary:", error);
//     return "Error generating summary.";
//   }
// };

// export const analyzeSentiment = async (text: string): Promise<'Positive' | 'Neutral' | 'Negative'> => {
//   const ai = getAIClient();
//   if (!ai) return 'Neutral';

//   try {
//     const response = await ai.models.generateContent({
//       model: 'gemini-3-flash-preview',
//       contents: `Analyze the sentiment of this business note. Return ONLY one word: "Positive", "Neutral", or "Negative".\n\nNote: ${text}`,
//     });
//     const sentiment = response.text?.trim();
//     if (sentiment === 'Positive' || sentiment === 'Negative') return sentiment;
//     return 'Neutral';
//   } catch (error) {
//     console.error("Error analyzing sentiment:", error);
//     return 'Neutral';
//   }
// };

// export const draftFollowUpEmail = async (customerName: string, lastInteraction: string): Promise<string> => {
//   const ai = getAIClient();
//   if (!ai) return "AI Service Unavailable";

//   try {
//     const response = await ai.models.generateContent({
//       model: 'gemini-3-flash-preview',
//       contents: `Write a professional, brief follow-up email to ${customerName} based on our last interaction. 
      
//       Last Interaction Context: ${lastInteraction}
      
//       Keep it friendly but professional. Do not include subject lines or placeholders if possible, just the body.`,
//     });
//     return response.text || "Could not generate email draft.";
//   } catch (error) {
//     console.error("Error drafting email:", error);
//     return "Error generating email.";
//   }
// };

// export const generateStrategicInsights = async (interactions: Interaction[], industry: string): Promise<string> => {
//   const ai = getAIClient();
//   if (!ai) return "AI Service Unavailable";

//   const context = interactions.map(i => `${i.date} (${i.type}): ${i.summary}`).join('\n');

//   try {
//     const response = await ai.models.generateContent({
//       model: 'gemini-3-pro-preview',
//       contents: `You are a strategic account manager. 
//       Industry: ${industry}
      
//       Recent Interactions:
//       ${context}
      
//       Provide 3 bullet points on the "Next Best Action" or strategic advice for growing this account.`,
//     });
//     return response.text || "No insights available.";
//   } catch (error) {
//     console.error("Error generating insights:", error);
//     return "Error generating insights.";
//   }
// };