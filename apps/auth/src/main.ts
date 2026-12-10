import { parse as parseQuery } from 'node:querystring';

import { bootstrapRestApplication } from '../../../libs/common/src/index.js';
import { AppModule } from './app.module.js';
import { registerNotificationTransports } from './interfaces/http/notification-stream.js';

void bootstrapRestApplication(AppModule, 'auth', async (app) => {
  await registerNotificationTransports(app);
  app.getHttpAdapter().getInstance().addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_request, body, done) => {
    const text = typeof body === 'string' ? body : '';
    if (text.length > 4096) {
      done(new Error('payload'), undefined);
      return;
    }
    done(null, parseQuery(text));
  });
});
