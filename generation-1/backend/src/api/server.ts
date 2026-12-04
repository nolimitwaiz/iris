import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import chatRoutes from './routes/chat.js';
import healthRoutes from './routes/health.js';
import extrasRoutes from './routes/extras.js';
import providerRoutes from './routes/provider.js';
import proactiveRoutes from './routes/proactive.js';
import ttsRoutes from './routes/tts.js';
import timelineRoutes from './routes/timeline.js';
import { startProactiveEngine } from '../proactive/scheduler.js';
import { warnIfUnauthenticated } from './middleware/auth.js';
import { apiLimit } from './middleware/rate-limit.js';

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api', apiLimit());

app.use(chatRoutes);
app.use(healthRoutes);
app.use(extrasRoutes);
app.use(providerRoutes);
app.use(proactiveRoutes);
app.use(ttsRoutes);
app.use(timelineRoutes);

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Iris agent running on port ${PORT}`);
  console.log(`Supabase: ${process.env.SUPABASE_URL ? 'connected' : 'in-memory mode'}`);
  warnIfUnauthenticated();

  // Start proactive engine after server is ready
  startProactiveEngine();
});
