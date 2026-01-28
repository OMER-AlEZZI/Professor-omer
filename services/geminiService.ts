
import { GoogleGenAI, Modality, Type } from "@google/genai";
import { FileData } from "../types";

export const geminiService = {
  async chat(message: string, history: { role: string; content: string }[], isImageMode: boolean = false) {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || "" });
    
    if (isImageMode) {
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{ parts: [{ text: `بأسلوب فني أكاديمي راقٍ وبدقة مجهرية، ارسم: ${message}` }] }],
      });
      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData) {
          return {
            text: "تم توليد اللوحة الأكاديمية المطلوبة في مختبر البروفيسور عمر. 🎨",
            imageUrl: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
            groundingChunks: []
          };
        }
      }
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: [
        ...history.map(h => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.content }] })),
        { role: 'user', parts: [{ text: message }] }
      ],
      config: {
        systemInstruction: "أنت البروفيسور عمر (Professor: omer)، المرجع الأكاديمي الأول. تمتاز إجاباتك بالدقة اللغوية، الرصانة، والعمق العلمي. لا تقبل بالحلول السطحية وتدقق في كل حرف. عند الحل، التزم دائماً برموز البروتوكول الخماسي مثل [المرحلة الأولى]، [المرحلة الثانية]، إلخ.",
        tools: [{ googleSearch: {} }]
      }
    });
    
    return {
      text: response.text || "",
      groundingChunks: response.candidates?.[0]?.groundingMetadata?.groundingChunks?.map((chunk: any) => ({
        title: chunk.web?.title || "مرجع أكاديمي",
        uri: chunk.web?.uri || ""
      })).filter((c: any) => c.uri) || []
    };
  },

  async textToSpeech(text: string) {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || "" });
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: { 
          voiceConfig: { 
            prebuiltVoiceConfig: { voiceName: 'Kore' } 
          } 
        }
      }
    });
    return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || "";
  },

  async solveCurriculumQuestions(curriculumFiles: FileData[], questionFile: FileData) {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || "" });
    
    const systemInstruction = `أنت البروفيسور عمر (Professor: omer)، قمة الهرم الأكاديمي. 
مهمتك الإلزامية: حل ورقة الأسئلة حصراً بناءً على المنهج المرفق، مع تفعيل "بروتوكول التدقيق الخماسي" حرفياً.

هيكل الرد الإلزامي:
1. [المرحلة الأولى] - التلخيص الشامل: جرد دقيق لكل ما ورد في المنهج ويتعلق بالأسئلة.
2. [المرحلة الثانية] - خطوات الحل الأكاديمي: حل تفصيلي مدعم بالمنطق العلمي.
3. [المرحلة الثالثة] - التحقق المنطقي: مراجعة الحل ضد القواعد العلمية الأساسية.
4. [المرحلة الرابعة] - التدقيق الحرفي المتناهي: إعادة قراءة الإجابة حرفاً بحرف، وتصحيح التشكيل والنحو (مثل التمييز بين المرفوع والمنصوب).
5. [المرحلة الخامسة] - النتيجة القطعية المعتمدة: الصياغة النهائية المهيأة للاعتماد.

ملاحظة هامة: يجب أن تظهر رموز المراحل [المرحلة الأولى]، [المرحلة الثانية]... إلخ، بوضوح في بداية كل فقرة.`;

    const curriculumParts = curriculumFiles
      .filter(f => f.status === 'ready' && f.data)
      .map(file => ({
        inlineData: { 
          data: file.data!.split(',')[1], 
          mimeType: file.mimeType 
        }
      }));
    
    if (!questionFile.data) throw new Error("بيانات ملف الأسئلة مفقودة.");

    const questionPart = {
      inlineData: { 
        data: questionFile.data.split(',')[1], 
        mimeType: questionFile.mimeType 
      }
    };

    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: {
        parts: [
          ...curriculumParts,
          questionPart,
          { text: "طبق بروتوكول التدقيق الخماسي الآن على هذه الأسئلة بمنتهى الصرامة الأكاديمية." }
        ]
      },
      config: {
        systemInstruction: systemInstruction,
        thinkingConfig: { thinkingBudget: 32000 },
        temperature: 0.1,
      }
    });

    return response.text;
  }
};
