import mongoose from 'mongoose';

const systemLogSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: true
  },
  action: {
    type: String,
    required: true,
    enum: [
      'login',
      'logout',
      'plugin_create',
      'plugin_update',
      'plugin_delete',
      'plugin_publish',
      'prompt_execute',
      'export',
      'api_call',
      'error',
      'system_change'
    ]
  },
  category: {
    type: String,
    enum: ['auth', 'plugin', 'prompt', 'export', 'system', 'error'],
    required: true
  },
  severity: {
    type: String,
    enum: ['info', 'warning', 'error', 'critical'],
    default: 'info'
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed
  },
  ipAddress: {
    type: String
  },
  userAgent: {
    type: String
  },
  errorMessage: {
    type: String
  },
  stackTrace: {
    type: String
  },
  anonymized: {
    type: Boolean,
    default: false
  },
  anonymizedAt: {
    type: Date
  }
}, {
  timestamps: true
});

systemLogSchema.index({ userId: 1, createdAt: -1 });
systemLogSchema.index({ action: 1, createdAt: -1 });
systemLogSchema.index({ category: 1, createdAt: -1 });
systemLogSchema.index({ severity: 1, createdAt: -1 });
systemLogSchema.index({ createdAt: -1 });
systemLogSchema.index({ anonymized: 1, createdAt: 1 });

const SystemLog = mongoose.model('SystemLog', systemLogSchema);

export default SystemLog;
