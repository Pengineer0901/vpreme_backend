import mongoose from 'mongoose';

const uiLayoutSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['list', 'card', 'detail', 'table', 'form', 'chat'],
    required: true
  },
  config: {
    type: mongoose.Schema.Types.Mixed,
    default: {} // ✅ Explicit default
  }
}, { 
  _id: false,
  minimize: false // ✅ Preserve empty objects
});

const logicBlockSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['fetch', 'transform', 'conditional', 'loop', 'static', 'render'],
    required: true
  },
  config: {
    type: mongoose.Schema.Types.Mixed,
    default: {} // ✅ Explicit default
  }
}, { 
  _id: false,
  minimize: false // ✅ Preserve empty objects
});

const pluginSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    trim: true,
    default: '' // ✅ Explicit default
  },
  type: {
    type: String,
    enum: ['interface', 'logic', 'chat'],
    required: true
  },
  status: {
    type: String,
    enum: ['draft', 'active', 'archived'],
    default: 'draft'
  },
  version: {
    type: Number,
    default: 1
  },
  ui: {
    layout: {
      type: uiLayoutSchema,
      default: {
        type: 'card', // ✅ Required field default
        config: {}
      }
    },
    components: {
      type: [mongoose.Schema.Types.Mixed],
      default: [] // ✅ CRITICAL: Explicit empty array default
    }
  },
  logic: {
    blocks: {
      type: [logicBlockSchema],
      default: [] // ✅ CRITICAL: Explicit empty array default
    },
    flow: {
      type: mongoose.Schema.Types.Mixed,
      default: {} // ✅ Explicit default
    }
  },
  schema: {
    type: mongoose.Schema.Types.Mixed,
    default: {} // ✅ Explicit default
  },
  settings: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  code: {
    type: String,
    default: null
  },
  preview: {
    ui: { type: String, default: null },
    logic: { type: String, default: null },
    code: { type: String, default: null }
  },
  metadata: {
    prompt: { type: String, default: '' },
    intent: { type: String, default: '' },
    tags: {
      type: [String],
      default: [] // ✅ CRITICAL: Explicit empty array default
    }
  }
}, {
  timestamps: true,
  minimize: false // ✅ Preserve all empty objects/arrays globally
});

// ✅ Indexes
pluginSchema.index({ userId: 1, status: 1 });
pluginSchema.index({ name: 1, userId: 1 });
pluginSchema.index({ type: 1 });

const Plugin = mongoose.model('Plugin', pluginSchema);

export default Plugin;
