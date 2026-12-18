const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createApp } = require('../server');

module.exports = createApp({
  teacherKey: process.env.TEACHER_KEY,
  demoKey: readFileSync(join(__dirname, '..', 'config', 'private', 'demo.key'))
});
