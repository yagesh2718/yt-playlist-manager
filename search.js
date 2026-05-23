import { GoogleGenerativeAI } from '@google/generative-ai';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import WebSocket from 'ws';

dotenv.config();

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY, {
  realtime: { transport: WebSocket }
});

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

async function askQuestion(userQuery) {
  try {
    console.log(`\n🗣️  You asked: "${userQuery}"`);
    console.log(`1. Turning your question into math vectors...`);
    
    // 1. Turn the user's question into 768 numbers
    const embeddingModel = genAI.getGenerativeModel({ model: "gemini-embedding-2" });
    const queryResult = await embeddingModel.embedContent(userQuery);
    const queryVector = queryResult.embedding.values;

    console.log(`2. Searching Supabase for the closest matching video chunks...`);
    
    // 2. Call the SQL function we just created!
    const { data: chunks, error } = await supabase.rpc('match_video_chunks', {
      query_embedding: queryVector,
      match_threshold: 0.5, // 0.5 means "only return decent matches"
      match_count: 3        // Get the top 3 best timestamps
    });

    if (error) throw error;
    if (!chunks || chunks.length === 0) {
        return console.log("No relevant topics found in this playlist.");
    }

    console.log(`3. Found ${chunks.length} matches! Asking Gemini to summarize the answer...`);

    // 3. Combine the chunks into a format Gemini can read
    let contextText = chunks.map(chunk => 
      `Video ID: ${chunk.video_id} at Timestamp: ${chunk.start_time_seconds}s\nTranscript: ${chunk.content}`
    ).join('\n\n');

    // 4. Pass the exact chunks to the smart reasoning model (Flash)
    const flashModel = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    const prompt = `
      You are a helpful college tutor. Answer the student's question using ONLY the video transcript context provided below. 
      Include the specific Video ID and timestamp where the answer is found.
      
      Student Question: ${userQuery}
      
      Transcript Context:
      ${contextText}
    `;

    const finalAnswer = await flashModel.generateContent(prompt);
    
    console.log(`\n=========================================`);
    console.log(`🎓 THE AI TUTOR SAYS:`);
    console.log(`=========================================`);
    console.log(finalAnswer.response.text());

  } catch (err) {
    console.error("❌ Search Error:", err.message);
  }
}

// Let's test the search! 
askQuestion("What is the difference between AI and machine learning?");