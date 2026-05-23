import { YoutubeTranscript } from 'youtube-transcript';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import WebSocket from 'ws'; 

dotenv.config();

// Connect to Supabase
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY, {
  realtime: { transport: WebSocket }
});

// Connect to Google Gemini
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

async function processVideo(videoId, playlistId, videoTitle) {
  try {
    console.log(`1. Fetching transcript for: ${videoTitle}...`);
    const transcript = await YoutubeTranscript.fetchTranscript(videoId);

    console.log(`2. Saving Playlist and Video details to Supabase...`);
    await supabase.from('playlists').upsert({ id: playlistId, title: "Test Course" });
    await supabase.from('videos').upsert({ id: videoId, playlist_id: playlistId, title: videoTitle });

    console.log(`3. Chopping transcript into chunks...`);
    let chunks = [];
    let currentText = "";
    let startTime = 0;

    for (let i = 0; i < transcript.length; i++) {
      if (i % 5 === 0) startTime = Math.floor(transcript[i].offset / 1000);
      currentText += transcript[i].text + " ";

      if ((i + 1) % 5 === 0 || i === transcript.length - 1) {
        chunks.push({ text: currentText.trim(), startTime });
        currentText = "";
      }
    }

    console.log(`4. Generating vectors for ${chunks.length} chunks...`);
    
    // 🔥 THE FIX: Using the active 2026 multimodal embedding model
    const embeddingModel = genAI.getGenerativeModel({ model: "gemini-embedding-2" });

    for (let j = 0; j < chunks.length; j++) {
      const chunk = chunks[j];
      const result = await embeddingModel.embedContent(chunk.text);
      const embeddingNumbers = result.embedding.values;

      const { error } = await supabase.from('video_chunks').insert({
        video_id: videoId,
        content: chunk.text,
        start_time_seconds: chunk.startTime,
        embedding: embeddingNumbers
      });

      if (error) {
          console.error("Database Save Error on chunk", j, error.message);
      }
    }

    console.log("✅ Success! Video completely indexed and ready for AI search.");
  } catch (err) {
    console.error("❌ An error occurred:", err.message);
  }
}

// Run the script
processVideo('7sB052Pz0sQ', 'playlist_123', 'MIT Deep Learning Basics');