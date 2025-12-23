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
  "wantsCode": true_or_false
}

intent options: ["create_html","preview_plugin","publish_plugin","undo","rename_system","general_query"]

Set "wantsCode": true ONLY if user explicitly asks for code, scripts, components, React, JS, functions, HTML, CSS, or similar.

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

// 🔥 UPDATED: Generate SINGLE HTML file with embedded JS/CSS + Bootstrap
async function generateHTMLPage(prompt) {
  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: `You are an expert web developer creating SINGLE HTML files with embedded CSS and JavaScript.

CRITICAL REQUIREMENTS:
1. Return ONLY complete, valid HTML code - NO markdown, backticks, explanations
2. Include Bootstrap 5 CDN in <head> 
3. Embed ALL CSS in <style> tags
4. Embed ALL JavaScript in <script> tags at end of body
5. Make it fully responsive and mobile-friendly
6. Single file - everything inline, no external files
7. Use semantic HTML5
8. Perfect functionality matching the prompt

Example structure:
<!DOCTYPE html>
<html>
<head>
  <title>Generated Page</title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <style>/* your css */</style>
</head>
<body>
  <div class="container">/* your content */</div>
  <script>/* your js */</script>
</body>
</html>

User request: "${prompt}"`,
        },
      ],
    });

    return response.choices[0].message.content.trim();
  } catch (error) {
    console.error('OpenAI HTML generation failed:', error);
    return `<!DOCTYPE html>
<html>
<head>
  <title>Generated Page</title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
</head>
<body>
  <div class="container mt-5">
    <div class="alert alert-info">
      <h4>Page Generated</h4>
      <p>Based on your prompt: "${prompt.replace(/"/g, '&quot;')}"</p>
    </div>
  </div>
</body>
</html>`;
  }
}

const interpretPrompt = (prompt) => {
  const lowerPrompt = prompt.toLowerCase();

  if (lowerPrompt.includes('create') || lowerPrompt.includes('build') || lowerPrompt.includes('make') || 
      lowerPrompt.includes('html') || lowerPrompt.includes('page') || lowerPrompt.includes('website')) {
    return { intent: 'create_html', wantsCode: true };
  }

  if (lowerPrompt.includes('preview') || lowerPrompt.includes('show')) {
    return { intent: 'preview_plugin', wantsCode: false };
  }

  if (lowerPrompt.includes('publish') || lowerPrompt.includes('activate')) {
    return { intent: 'publish_plugin', wantsCode: false };
  }

  if (lowerPrompt.includes('undo') || lowerPrompt.includes('revert') || lowerPrompt.includes('rollback')) {
    return { intent: 'undo', wantsCode: false };
  }

  if (lowerPrompt.includes('change name') || lowerPrompt.includes('rename')) {
    return { intent: 'rename_system', wantsCode: false };
  }

  return { intent: 'general_query', wantsCode: false };
};

// -------------------- SESSION-BASED HISTORY --------------------
async function getOrCreateSessionHistory(userId, sessionId, newMessage) {
  let history = await PromptHistory.findOne({
    userId,
    sessionId
  });

  if (!history) {
    history = await PromptHistory.create({
      userId,
      sessionId,
      messages: [newMessage],
      createdAt: new Date()
    });
  } else {
    history.messages.push(newMessage);
    await history.save();
  }

  return history;
}

// 🔥 SIMPLIFIED: Single HTML plugin generator
const generateHTMLPluginFromPrompt = (prompt) => {
  const timestamp = Date.now();
  const pluginName = `html_page_${timestamp}`;

  return {
    name: pluginName,
    description: `Single HTML page generated from: ${prompt}`,
    type: 'html',
    ui: {
      layout: { type: 'html', config: {} },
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
      intent: 'create_html',
      tags: ['html', 'bootstrap'],
    },
  };
};

// 🔥 UPDATED: Build ZIP with single HTML file
async function buildHTMLZip({ pluginName, htmlCode, prompt }) {
  const zip = new JSZip();
  
  // Generate clean filename from prompt
  const cleanName = pluginName.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
  
  zip.file(`${cleanName}.html`, htmlCode);
  zip.file('README.txt', `Generated HTML page from prompt: "${prompt}"\n\nOpen ${cleanName}.html in any browser to view.`);

  return await zip.generateAsync({ type: 'base64' });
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

    const { intent, wantsCode } = await classifyIntentWithOpenAI(prompt);

    let responseMessage = 'I understand your request.';
    let pluginData = null;
    let zipBase64 = null;
    let htmlPreview = null;

    // 🔥 SIMPLIFIED: Only create HTML pages
    if (intent === 'create_html' && wantsCode) {
      const pluginConfig = generateHTMLPluginFromPrompt(prompt);
      
      // Generate HTML code
      const generatedHTML = await generateHTMLPage(prompt);
      htmlPreview = generatedHTML.substring(0, 1000) + '...'; // Preview snippet
      
      // Create ZIP download
      zipBase64 = await buildHTMLZip({
        pluginName: pluginConfig.name,
        htmlCode: generatedHTML,
        prompt: prompt
      });

      // RAW MONGODB INSERT - BYPASSES VALIDATION
      const rawPluginData = {
        name: pluginConfig.name,
        description: pluginConfig.description,
        type: pluginConfig.type,
        ui: {
          layout: {
            type: 'html',
            config: {}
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
          tags: pluginConfig.metadata.tags
        },
        userId: new mongoose.Types.ObjectId(req.userId),
        status: 'draft',
        version: 1,
        code: generatedHTML, // Store full HTML code
        htmlPreview: htmlPreview,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const pluginResult = await Plugin.collection.insertOne(rawPluginData);
      const pluginDoc = await Plugin.findById(pluginResult.insertedId);

      await PluginVersion.create({
        pluginId: pluginDoc._id,
        version: 1,
        snapshot: pluginDoc.toObject(),
        changeDescription: 'HTML page created',
        createdBy: req.userId,
      });

      pluginData = pluginDoc;
      responseMessage = `✅ HTML page "${pluginConfig.name}" created! Download the ZIP below or preview the code.`;
    } else if (intent === 'preview_plugin') {
      responseMessage = 'To preview a plugin, please select it from the plugins panel on the right.';
    } else if (intent === 'publish_plugin') {
      responseMessage = 'To publish a plugin, select a draft plugin and click preview, then confirm publication.';
    } else if (intent === 'undo') {
      responseMessage = 'To undo changes, select a plugin and I can restore a previous version.';
    } else if (intent === 'rename_system') {
      responseMessage = 'System renaming is available. What would you like to rename VPREME to?';
    } else {
      responseMessage = 'Try: "Create a calculator", "Build a todo list", "Make a dashboard", "Create a login form" - I\'ll generate complete HTML pages with Bootstrap!';
    }

    // SESSION-BASED HISTORY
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
        htmlPreview: pluginData.htmlPreview,
        createdAt: pluginData.createdAt,
        updatedAt: pluginData.updatedAt,
      } : null,
      download: zipBase64 ? {
        filename: `${pluginData?.name || 'page'}.zip`,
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
      .limit(parseInt(limit.toString(), 10));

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

// 🔥 UPDATED: HTML Download - Single file download
router.get('/plugins/:id/download', protect, async (req, res) => {
  try {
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

    if (!plugin.code) {
      return res.status(400).json({
        success: false,
        message: 'No HTML code available for download'
      });
    }

    // Clean filename
    const cleanName = plugin.name.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
    
    res.set({
      'Content-Type': 'text/html',
      'Content-Disposition': `attachment; filename="${cleanName}.html"`,
    });

    return res.send(plugin.code);

  } catch (error) {
    console.error('Plugin download error:', error);
    res.status(500).json({
      success: false,
      message: 'Download failed'
    });
  }
});

export default router;
