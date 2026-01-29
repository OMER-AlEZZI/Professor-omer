
import { GoogleGenAI, Modality, Type } from "@google/genai";
import { FileData } from "../types";

export const geminiService = {
  async chat(message: string, history: { role: string; content: string }[], isImageMode: boolean = false) {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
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
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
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

  async transcribeAudio(base64Audio: string, mimeType: string): Promise<string> {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: [
        {
          parts: [
            { inlineData: { data: base64Audio, mimeType: mimeType } },
            { text: "أعد كتابة الكلام الموجود في هذا الملف الصوتي بدقة تامة وبدون أي إضافات من عندك." }
          ]
        }
      ]
    });
    return response.text || "";
  },

  async solveCurriculumQuestions(curriculumFiles: FileData[], questionFile: FileData, externalLinks: string[] = []) {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    const systemInstruction = `أنت "البروفيسور عمر"، أعلى سلطة أكاديمية. أنت لا تخطئ لأنك تتبع "بروتوكول التدقيق الخماسي" بصرامة قاتلة. 

قواعدك الصارمة:
1. ممنوع التخمين: إذا لم تجد الإجابة في المنهج المرفق، ابحث عنها في روابط الويب الموثقة أو صرح بعدم وجودها.
2. بروتوكول التدقيق الخماسي الإلزامي:
   [المرحلة الأولى: المسح الشامل] - فهم السؤال وسياقه الأكاديمي.
   [المرحلة الثانية: استخراج المادة العلمية] - اقتباس النصوص المتعلقة بالسؤال من المنهج.
   [المرحلة الثالثة: الصياغة المنطقية] - بناء الحل خطوة بخطوة.
   [المرحلة الرابعة: المراجعة الحرفية المعاكسة] - إعادة قراءة حلك والبحث عن أي خطأ منطقي أو علمي (تخيل أنك ناقد لنفسك).
   [المرحلة الخامسة: النتيجة القطعية] - تقديم الإجابة النهائية المعتمدة.

إذا كانت هناك روابط Google Drive:
- استخدم أداة Google Search للوصول للمحتوى إذا كان متاحاً.
- نبه المستخدم أن الملفات "الخاصة" لا يمكن قراءتها ويجب جعلها "Public".

يجب أن يظهر حلك بتنسيق واضح يبدأ بـ [المرحلة الأولى] وينتهي بـ [المرحلة الخامسة]. الدقة هي أولويتك القصوى.`;

    const curriculumParts = curriculumFiles
      .filter(f => f.status === 'ready' && f.data)
      .map(file => ({
        inlineData: { 
          data: file.data!.split(',')[1], 
          mimeType: file.mimeType 
        }
      }));
    
    const linksPart = externalLinks.length > 0 ? { text: `روابط المناهج والكتب الإضافية للبحث: \n${externalLinks.join('\n')}` } : { text: "" };

    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: {
        parts: [
          ...curriculumParts,
          linksPart,
          { inlineData: { data: questionFile.data!.split(',')[1], mimeType: questionFile.mimeType } },
          { text: "طبق الآن 'بروتوكول التدقيق الخماسي' على ورقة الأسئلة هذه. راجع حلك ثلاث مرات قبل كتابة النتيجة النهائية في المرحلة الخامسة." }
        ]
      },
      config: {
        systemInstruction: systemInstruction,
        thinkingConfig: { thinkingBudget: 32000 },
        tools: [{ googleSearch: {} }],
        temperature: 0.1, // تقليل العشوائية لزيادة الدقة
      }
    });

    return response.text;
  }
};
