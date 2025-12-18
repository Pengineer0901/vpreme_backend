import mongoose from 'mongoose';

const promptHistorySchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  sessionId: {
    type: String,
    required: true
  },
  // ✅ REPLACED: Single prompt/response → Message array for full conversations
  messages: [{
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true
    },
    content: {
      type: String,
      required: true
    },
    timestamp: {
      type: Date,
      default: Date.now
    },
    pluginId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Plugin'
    },
    intent: {
      type: String
    }
  }],
  // ✅ Backward compatibility - keep for existing data
  prompt: {
    type: String
  },
  response: {
    type: String
  },
  actionsTaken: [{
    action: String,
    result: String,
    timestamp: Date
  }],
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  }
}, {
  timestamps: true,
  minimize: false // ✅ Preserve empty arrays/objects
});

// ✅ Indexes for session-based queries
promptHistorySchema.index({ userId: 1, sessionId: 1 });
promptHistorySchema.index({ userId: 1, createdAt: -1 });
promptHistorySchema.index({ 'messages.pluginId': 1 });

const PromptHistory = mongoose.model('PromptHistory', promptHistorySchema);

export default PromptHistory;
