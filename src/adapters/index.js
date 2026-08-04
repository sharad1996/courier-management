const UrbaneBoltAdapter = require('./urbaneboltAdapter');
const MockCourierAdapter = require('./mockCourierAdapter');
const config = require('../config');

const adapterCreators = {
  urbanebolt: () => new UrbaneBoltAdapter(config.urbaneBolt),
  mockcourier: () => new MockCourierAdapter()
};

const adapterInstances = {};

const getAdapter = (courierPartner) => {
  if (!adapterCreators[courierPartner]) {
    const error = new Error(`Unsupported courier partner: ${courierPartner}`);
    error.status = 400;
    error.body = {
      error: {
        code: 'UNKNOWN_COURIER',
        message: 'Unsupported courier partner',
        supported: config.supportedCouriers
      }
    };
    throw error;
  }

  if (!adapterInstances[courierPartner]) {
    adapterInstances[courierPartner] = adapterCreators[courierPartner]();
  }

  return adapterInstances[courierPartner];
};

module.exports = { getAdapter, supportedCouriers: config.supportedCouriers };
