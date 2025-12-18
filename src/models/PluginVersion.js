import mongoose from 'mongoose';

const pluginVersionSchema = new mongoose.Schema({
  pluginId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Plugin',
    required: true
  },
  version: {
    type: Number,
    required: true
  },
  snapshot: {
    type: mongoose.Schema.Types.Mixed,
    required: true
  },
  changeDescription: {
    type: String
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  }
}, {
  timestamps: true
});

pluginVersionSchema.index({ pluginId: 1, version: -1 });

const PluginVersion = mongoose.model('PluginVersion', pluginVersionSchema);

export default PluginVersion;
