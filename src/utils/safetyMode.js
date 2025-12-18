export const isSafeModeEnabled = () => {
  return process.env.SAFE_MODE_ENABLED === 'true';
};

export const isCodeWriteAllowed = () => {
  return process.env.ALLOW_CODE_WRITE === 'true';
};

export const isSimulationMode = () => {
  const hasAmazonKeys =
    process.env.AMAZON_PARTNER_TAG &&
    process.env.AMAZON_ACCESS_KEY &&
    process.env.AMAZON_SECRET_KEY;

  return !hasAmazonKeys;
};

export const executeSafely = async (operation, simulatedResult = null) => {
  if (isSafeModeEnabled()) {
    console.log('[SAFE MODE] Operation blocked:', operation);
    return {
      success: true,
      simulated: true,
      message: 'Operation executed in safe mode (simulated)',
      result: simulatedResult
    };
  }

  return null;
};

export const writeFileSafely = async (filepath, content) => {
  if (!isCodeWriteAllowed()) {
    console.log('[CODE WRITE BLOCKED]', filepath);
    return {
      success: false,
      blocked: true,
      message: 'Code writing is disabled. Enable ALLOW_CODE_WRITE to write files.',
      proposedPath: filepath,
      proposedContent: content
    };
  }

  return null;
};

export const getSafetyStatus = () => {
  return {
    safeModeEnabled: isSafeModeEnabled(),
    codeWriteAllowed: isCodeWriteAllowed(),
    simulationMode: isSimulationMode(),
    environment: process.env.NODE_ENV || 'development'
  };
};

export const validateOperation = (operationType) => {
  const status = getSafetyStatus();

  const warnings = [];

  if (status.safeModeEnabled && ['delete', 'update', 'create'].includes(operationType)) {
    warnings.push('Safe mode is enabled. External write operations are blocked.');
  }

  if (!status.codeWriteAllowed && operationType === 'write_file') {
    warnings.push('Code writing is disabled. File write operations will be blocked.');
  }

  if (status.simulationMode && operationType === 'amazon_api') {
    warnings.push('Amazon API credentials not found. Running in simulation mode.');
  }

  return {
    allowed: status.safeModeEnabled ? false : true,
    warnings,
    status
  };
};
