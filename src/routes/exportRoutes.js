import express from 'express';
import { protect } from '../middleware/auth.js';
import Plugin from '../models/Plugin.js';
import { exportPluginToBolt } from '../utils/boltExporter.js';
import { logAction } from '../utils/privacy.js';

const router = express.Router();

router.get('/plugin/:id', protect, async (req, res) => {
  try {
    const plugin = await Plugin.findOne({
      _id: req.params.id,
      userId: req.userId
    });

    if (!plugin) {
      return res.status(404).json({
        success: false,
        message: 'Plugin not found'
      });
    }

    const boltExport = exportPluginToBolt(plugin);

    await logAction(req.userId, 'plugin_export', 'export', {
      pluginId: plugin._id,
      pluginName: plugin.name
    });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${plugin.name.replace(/\s+/g, '-')}-bolt-export.json"`);

    res.json({
      success: true,
      data: boltExport
    });
  } catch (error) {
    console.error('Export plugin error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to export plugin'
    });
  }
});

router.get('/all-plugins', protect, async (req, res) => {
  try {
    const plugins = await Plugin.find({ userId: req.userId, status: 'active' });

    const exports = plugins.map(plugin => exportPluginToBolt(plugin));

    await logAction(req.userId, 'bulk_plugin_export', 'export', {
      count: plugins.length
    });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="vpreme-all-plugins-bolt-export.json"');

    res.json({
      success: true,
      data: {
        plugins: exports,
        exportDate: new Date().toISOString(),
        totalCount: exports.length
      }
    });
  } catch (error) {
    console.error('Export all plugins error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to export plugins'
    });
  }
});

export default router;
