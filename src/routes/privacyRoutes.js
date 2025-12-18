import express from 'express';
import { protect } from '../middleware/auth.js';
import {
  recordConsent,
  getUserConsent,
  exportUserData,
  deleteUserData,
  checkConsentRequired
} from '../utils/privacy.js';

const router = express.Router();

router.post('/consent', protect, async (req, res) => {
  try {
    const { dataProcessing, marketing, thirdParty } = req.body;

    const consent = await recordConsent(
      req.userId,
      { dataProcessing, marketing, thirdParty },
      req.ip,
      req.get('user-agent')
    );

    res.json({
      success: true,
      message: 'Consent recorded successfully',
      data: { consent }
    });
  } catch (error) {
    console.error('Consent error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to record consent'
    });
  }
});

router.get('/consent', protect, async (req, res) => {
  try {
    const consent = await getUserConsent(req.userId);
    const consentRequired = await checkConsentRequired(req.userId);

    res.json({
      success: true,
      data: {
        consent,
        consentRequired,
        policyVersion: process.env.PRIVACY_POLICY_VERSION || '1.0'
      }
    });
  } catch (error) {
    console.error('Get consent error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve consent'
    });
  }
});

router.get('/export', protect, async (req, res) => {
  try {
    const userData = await exportUserData(req.userId);

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="user-data-${req.userId}.json"`);

    res.json({
      success: true,
      data: userData
    });
  } catch (error) {
    console.error('Export error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to export user data'
    });
  }
});

router.delete('/delete-account', protect, async (req, res) => {
  try {
    const { confirmation } = req.body;

    if (confirmation !== 'DELETE_MY_ACCOUNT') {
      return res.status(400).json({
        success: false,
        message: 'Please confirm account deletion by sending confirmation: "DELETE_MY_ACCOUNT"'
      });
    }

    await deleteUserData(req.userId);

    res.json({
      success: true,
      message: 'Account and all associated data have been permanently deleted'
    });
  } catch (error) {
    console.error('Delete account error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete account'
    });
  }
});

router.get('/policy', async (req, res) => {
  try {
    res.json({
      success: true,
      data: {
        version: process.env.PRIVACY_POLICY_VERSION || '1.0',
        hostingRegion: process.env.HOSTING_REGION || 'US',
        logRetentionDays: parseInt(process.env.LOG_RETENTION_DAYS || '90'),
        anonymizeAfterDays: parseInt(process.env.ANONYMIZE_LOGS_AFTER_DAYS || '30'),
        lastUpdated: '2024-01-01',
        dataTypes: [
          'User account information',
          'Authentication tokens',
          'Usage logs',
          'Plugin data',
          'Prompt history'
        ],
        rights: [
          'Right to access your data',
          'Right to export your data',
          'Right to delete your data',
          'Right to withdraw consent'
        ]
      }
    });
  } catch (error) {
    console.error('Policy error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve policy information'
    });
  }
});

export default router;
