import express from 'express';
import OpenAI from 'openai';
import JSZip from 'jszip';

import { protect } from '../middleware/auth.js';
import Plugin from '../models/Plugin.js';
import PromptHistory from '../models/PromptHistory.js';
import PluginVersion from '../models/PluginVersion.js';
import { exportPluginToBolt } from '../utils/boltExporter.js';
import mongoose from 'mongoose';

const router = express.Router();

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// -------------------- OpenAI helpers --------------------

async function classifyIntentWithOpenAI(prompt) {
  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: `You are an intent classifier for a UI/plugin builder.

Return ONLY valid JSON in this exact format: 
{
  "intent": "one_of_these",
  "type": "one_of_these_or_null", 
  "wantsCode": true_or_false
}

intent options: ["create_interface","create_logic","create_chat","preview_plugin","publish_plugin","undo","rename_system","general_query"]
type options: ["list","card","form","chat","transform",null]

Set "wantsCode": true ONLY if user explicitly asks for code, scripts, components, React, JS, functions, or similar.

User prompt: "${prompt}"`,
        },
      ],
      response_format: { type: "json_object" },
    });

    const jsonText = response.choices[0].message.content;
    return JSON.parse(jsonText);
  } catch (error) {
    console.error('OpenAI intent classification failed:', error);
    return interpretPrompt(prompt);
  }
}

async function generateCodeOnly(prompt) {
  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: `You are a code generator.
Return ONLY valid code for a single file.
No explanations, comments, markdown, backticks, or prose.
Just the raw code.`,
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
    });

    return response.choices[0].message.content.trim();
  } catch (error) {
    console.error('OpenAI code generation failed:', error);
    return '// Code generation failed - please try again';
  }
}

const interpretPrompt = (prompt) => {
  const lowerPrompt = prompt.toLowerCase();

  if (lowerPrompt.includes('create') || lowerPrompt.includes('build') || lowerPrompt.includes('make')) {
    if (lowerPrompt.includes('list') || lowerPrompt.includes('table')) {
      return { intent: 'create_interface', type: 'list', wantsCode: false };
    }
    if (lowerPrompt.includes('card') || lowerPrompt.includes('grid')) {
      return { intent: 'create_interface', type: 'card', wantsCode: false };
    }
    if (lowerPrompt.includes('form') || lowerPrompt.includes('input')) {
      return { intent: 'create_interface', type: 'form', wantsCode: false };
    }
    if (lowerPrompt.includes('chat') || lowerPrompt.includes('conversation')) {
      return { intent: 'create_chat', type: 'chat', wantsCode: false };
    }
    if (lowerPrompt.includes('transform') || lowerPrompt.includes('process')) {
      return { intent: 'create_logic', type: 'transform', wantsCode: false };
    }
    return { intent: 'create_interface', type: 'card', wantsCode: false };
  }

  if (lowerPrompt.includes('preview') || lowerPrompt.includes('show')) {
    return { intent: 'preview_plugin', type: null, wantsCode: false };
  }

  if (lowerPrompt.includes('publish') || lowerPrompt.includes('activate')) {
    return { intent: 'publish_plugin', type: null, wantsCode: false };
  }

  if (lowerPrompt.includes('undo') || lowerPrompt.includes('revert') || lowerPrompt.includes('rollback')) {
    return { intent: 'undo', type: null, wantsCode: false };
  }

  if (lowerPrompt.includes('change name') || lowerPrompt.includes('rename')) {
    return { intent: 'rename_system', type: null, wantsCode: false };
  }

  return { intent: 'general_query', type: null, wantsCode: false };
};

// -------------------- Plugin helpers --------------------

const generatePluginFromIntent = (intent, type, prompt) => {
  const timestamp = Date.now();
  const pluginName = `${type || 'plugin'}_${timestamp}`;

  const uiLayouts = {
    list: { type: 'list', config: { itemLayout: 'vertical', showHeader: true, pagination: true } },
    card: { type: 'card', config: { columns: 3, gap: 16, responsive: true } },
    form: { type: 'form', config: { layout: 'vertical', validation: true, submitButton: true } },
    chat: { type: 'chat', config: { showTimestamp: true, showAvatar: true, enableInput: true } },
  };

  return {
    name: pluginName,
    description: `Generated from: ${prompt}`,
    type: intent === 'create_logic' ? 'logic' : intent === 'create_chat' ? 'chat' : 'interface',
    ui: {
      layout: uiLayouts[type] || uiLayouts.card,
      components: [],
    },
    logic: {
      blocks: [],
      flow: {},
    },
    schema: {},
    settings: {},
    metadata: {
      prompt,
      intent,
      tags: [],
    },
  };
};

// 1. NEW: AI File Extension Detector
async function detectFileExtension(prompt) {
  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{
        role: 'system',
        content: `Return ONLY file extension (with dot):

"Python" → ".py" | "React" → ".jsx" | "HTML" → ".html" | "CSS" → ".css" | "JS" → ".js"
Prompt: "${prompt}"

ONLY extension:`
      }],
      max_tokens: 5,
    });
    return response.choices[0].message.content.trim() || '.js';
  } catch (error) {
    return '.js';
  }
}

// 2. UPDATED: Smart ZIP Builder
async function buildPluginZip({ pluginName, code, prompt }) {
  const zip = new JSZip();
  const extension = await detectFileExtension(prompt);  // 🔥 AI detects

  zip.file(`plugin/index${extension}`, code);
  zip.file('plugin/plugin.json', JSON.stringify({
    name: pluginName,
    version: '1.0.0',
    main: `index${extension}`,
    language: extension.replace('.', ''),
  }, null, 2));

  return await zip.generateAsync({ type: 'base64' });
}


// -------------------- SESSION-BASED HISTORY --------------------
async function getOrCreateSessionHistory(userId, sessionId, newMessage) {
  let history = await PromptHistory.findOne({
    userId,
    sessionId
  });

  if (!history) {
    // Create new session
    history = await PromptHistory.create({
      userId,
      sessionId,
      messages: [newMessage],
      createdAt: new Date()
    });
  } else {
    // Append to existing session
    history.messages.push(newMessage);
    await history.save();
  }

  return history;
}

// -------------------- Routes --------------------

router.post('/execute', protect, async (req, res) => {
  try {
    const { prompt, sessionId = `session_${Date.now()}` } = req.body;
    console.log('Prompt:', prompt, 'Session:', sessionId);

    if (!prompt) {
      return res.status(400).json({
        success: false,
        message: 'Prompt is required',
      });
    }

    const { intent, type, wantsCode } = await classifyIntentWithOpenAI(prompt);

    let responseMessage = 'I understand your request.';
    let pluginData = null;
    let zipBase64 = null;

    if (intent === 'create_interface' || intent === 'create_logic' || intent === 'create_chat') {
      const pluginConfig = generatePluginFromIntent(intent, type, prompt);

      let generatedCode = null;
      if (wantsCode) {
        generatedCode = await generateCodeOnly(prompt);
        zipBase64 = await buildPluginZip({
          pluginName: pluginConfig.name,
          code: generatedCode,
          prompt: prompt  // 🔥 Pass prompt for AI detection
        });

      }

      // 🔥 RAW MONGODB INSERT - BYPASSES VALIDATION
      const rawPluginData = {
        name: pluginConfig.name,
        description: pluginConfig.description,
        type: pluginConfig.type,
        ui: {
          layout: {
            type: pluginConfig.ui.layout.type || 'card',
            config: pluginConfig.ui.layout.config || {}
          },
          components: []
        },
        logic: {
          blocks: [],
          flow: {}
        },
        schema: {},
        settings: {},
        metadata: {
          prompt: pluginConfig.metadata.prompt,
          intent: pluginConfig.metadata.intent,
          tags: []
        },
        userId: new mongoose.Types.ObjectId(req.userId),
        status: 'draft',
        version: 1,
        code: generatedCode || null,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const pluginResult = await Plugin.collection.insertOne(rawPluginData);
      const pluginDoc = await Plugin.findById(pluginResult.insertedId);

      await PluginVersion.create({
        pluginId: pluginDoc._id,
        version: 1,
        snapshot: pluginDoc.toObject(),
        changeDescription: 'Initial creation',
        createdBy: req.userId,
      });

      pluginData = pluginDoc;
      responseMessage = wantsCode
        ? `✅ Code generated! Download ${pluginConfig.name}.zip below.`
        : `✅ Plugin "${pluginConfig.name}" created!`;
    } else if (intent === 'preview_plugin') {
      responseMessage = 'To preview a plugin, please select it from the plugins panel on the right.';
    } else if (intent === 'publish_plugin') {
      responseMessage = 'To publish a plugin, select a draft plugin and click preview, then confirm publication.';
    } else if (intent === 'undo') {
      responseMessage = 'To undo changes, select a plugin and I can restore a previous version.';
    } else if (intent === 'rename_system') {
      responseMessage = 'System renaming is available. What would you like to rename VPREME to?';
    } else {
      responseMessage = 'I can create interfaces, logic plugins, chat components, or generate downloadable code. Try: "Create a product list" or "Generate React component code"';
    }

    // ✅ SESSION-BASED HISTORY - Append to existing OR create new
    const userMessage = {
      role: 'user',
      content: prompt,
      timestamp: new Date()
    };

    const assistantMessage = {
      role: 'assistant',
      content: responseMessage,
      timestamp: new Date(),
      pluginId: pluginData?._id
    };

    await getOrCreateSessionHistory(req.userId, sessionId, userMessage);
    await getOrCreateSessionHistory(req.userId, sessionId, assistantMessage);

    res.json({
      success: true,
      message: responseMessage,
      intent,
      sessionId,
      plugin: pluginData ? {
        id: pluginData._id,
        name: pluginData.name,
        description: pluginData.description,
        type: pluginData.type,
        status: pluginData.status,
        version: pluginData.version,
        createdAt: pluginData.createdAt,
        updatedAt: pluginData.updatedAt,
      } : null,
      download: zipBase64 ? {
        filename: `${pluginData?.name || 'plugin'}.zip`,
        base64: zipBase64,
        mimeType: 'application/zip',
      } : null,
    });
  } catch (error) {
    console.error('Prompt execution error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to execute prompt',
      error: error.message,
    });
  }
});

// ✅ FIXED: Syntax error corrected
router.get('/history', protect, async (req, res) => {
  try {
    const { sessionId, limit = 50 } = req.query;

    let query = { userId: req.userId };
    if (sessionId) query.sessionId = sessionId;

    const history = await PromptHistory.find(query)
      .sort({ createdAt: -1 })
      .limit(parseInt(limit.toString(), 10));  // ✅ FIXED: limit.toString()

    res.json({
      success: true,
      data: { history },
    });
  } catch (error) {
    console.error('Get history error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch history',
    });
  }
});

router.delete('/history/:id', protect, async (req, res) => {
  try {
    const history = await PromptHistory.findOneAndDelete({
      _id: req.params.id,
      userId: req.userId,
    });

    if (!history) {
      return res.status(404).json({
        success: false,
        message: 'History session not found',
      });
    }

    res.json({
      success: true,
      message: `Session "${history.sessionId}" deleted successfully`,
    });
  } catch (error) {
    console.error('Delete history error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete history',
    });
  }
});

router.get('/plugins', protect, async (req, res) => {
  try {
    const { status, type } = req.query;
    const query = { userId: req.userId };

    if (status) query.status = status;
    if (type) query.type = type;

    console.log(query);
    const plugins = await Plugin.find(query).sort({ updatedAt: -1 });
    console.log(plugins);

    res.json({
      success: true,
      data: { plugins },
    });
  } catch (error) {
    console.error('Get plugins error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch plugins',
    });
  }
});

router.get('/plugins/:id', protect, async (req, res) => {
  try {
    const plugin = await Plugin.findOne({
      _id: req.params.id,
      userId: req.userId,
    });

    if (!plugin) {
      return res.status(404).json({
        success: false,
        message: 'Plugin not found',
      });
    }

    res.json({
      success: true,
      data: { plugin },
    });
  } catch (error) {
    console.error('Get plugin error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch plugin',
    });
  }
});

router.put('/plugins/:id', protect, async (req, res) => {
  try {
    const plugin = await Plugin.findOne({
      _id: req.params.id,
      userId: req.userId,
    });

    if (!plugin) {
      return res.status(404).json({
        success: false,
        message: 'Plugin not found',
      });
    }

    const updates = req.body;
    Object.assign(plugin, updates);
    plugin.version += 1;
    await plugin.save();

    await PluginVersion.create({
      pluginId: plugin._id,
      version: plugin.version,
      snapshot: plugin.toObject(),
      changeDescription: 'Updated via API',
      createdBy: req.userId,
    });

    res.json({
      success: true,
      message: 'Plugin updated',
      data: { plugin },
    });
  } catch (error) {
    console.error('Update plugin error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update plugin',
    });
  }
});

router.post('/plugins/:id/publish', protect, async (req, res) => {
  try {
    const plugin = await Plugin.findOne({
      _id: req.params.id,
      userId: req.userId,
    });

    if (!plugin) {
      return res.status(404).json({
        success: false,
        message: 'Plugin not found',
      });
    }

    plugin.status = 'active';
    await plugin.save();

    res.json({
      success: true,
      message: 'Plugin published successfully',
      data: { plugin },
    });
  } catch (error) {
    console.error('Publish plugin error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to publish plugin',
    });
  }
});

router.post('/plugins/:id/revert/:version', protect, async (req, res) => {
  try {
    const version = await PluginVersion.findOne({
      pluginId: req.params.id,
      version: req.params.version,
      createdBy: req.userId,
    });

    if (!version) {
      return res.status(404).json({
        success: false,
        message: 'Version not found',
      });
    }

    const plugin = await Plugin.findOne({
      _id: req.params.id,
      userId: req.userId,
    });

    if (!plugin) {
      return res.status(404).json({
        success: false,
        message: 'Plugin not found',
      });
    }

    Object.assign(plugin, version.snapshot);
    plugin.version += 1;
    await plugin.save();

    await PluginVersion.create({
      pluginId: plugin._id,
      version: plugin.version,
      snapshot: plugin.toObject(),
      changeDescription: `Reverted to version ${req.params.version}`,
      createdBy: req.userId,
    });

    res.json({
      success: true,
      message: 'Plugin reverted successfully',
      data: { plugin },
    });
  } catch (error) {
    console.error('Revert plugin error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to revert plugin',
    });
  }
});

router.delete('/plugins/:id', protect, async (req, res) => {
  try {
    const plugin = await Plugin.findOneAndDelete({
      _id: req.params.id,
      userId: req.userId,
    });

    if (!plugin) {
      return res.status(404).json({
        success: false,
        message: 'Plugin not found',
      });
    }

    await PluginVersion.deleteMany({ pluginId: req.params.id });

    res.json({
      success: true,
      message: 'Plugin deleted successfully',
    });
  } catch (error) {
    console.error('Delete plugin error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete plugin',
    });
  }
});

// ✅ NEW: Plugin ZIP Download Route
router.get('/plugins/:id/download', protect, async (req, res) => {
  try {
    // Find plugin (convert req.userId to ObjectId)
    const plugin = await Plugin.findOne({
      _id: req.params.id,
      userId: new mongoose.Types.ObjectId(req.userId)
    });

    if (!plugin) {
      return res.status(404).json({
        success: false,
        message: 'Plugin not found'
      });
    }

    // If plugin has code, create ZIP
    if (plugin.code) {
      const zip = new JSZip();
      const extension = plugin.code.includes('def ') || plugin.code.includes('import ') ? '.py' :
        plugin.code.includes('function') || plugin.code.includes('const ') ? '.js' :
          plugin.code.includes('<div') ? '.html' : '.js';

      zip.file(`plugin/${plugin.name}/index${extension}`, plugin.code);
      zip.file(`plugin/${plugin.name}/plugin.json`, JSON.stringify({
        name: plugin.name,
        version: `v${plugin.version}`,
        main: `index${extension}`,
        type: plugin.type
      }, null, 2));

      const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });

      res.set({
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${plugin.name}.zip"`,
        'Content-Length': zipBuffer.length
      });

      return res.send(zipBuffer);
    }

    // No code? Return JSON error
    return res.status(400).json({
      success: false,
      message: 'No code available for download'
    });

  } catch (error) {
    console.error('Plugin download error:', error);
    res.status(500).json({
      success: false,
      message: 'Download failed'
    });
  }
});


export default router;
