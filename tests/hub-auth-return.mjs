import test from 'node:test';
import assert from 'node:assert/strict';
import { emailReturnPath, hubReturnPath, staffReturnPath } from '../lib/auth/return-path.ts';

test('the shared sign-in opens only known local app routes', () => {
  for (const path of ['/hub', '/hub/books', '/projects', '/admin', '/apps', '/finance', '/taxes']) assert.equal(hubReturnPath(path), path);
});

test('external, encoded, nested, and ambiguous destinations cannot escape the Hub', () => {
  for (const value of [undefined, null, '', 'https://outside.example', '//outside.example', '/\\outside.example', '\\outside.example', '%2f%2foutside.example', '/hub?next=https://outside.example', '/hub/books?next=https://outside.example', '/hub/books/other-user', '/projects/other-client', '/admin/login', '/account/password', ['/admin'], { next: '/admin' }]) {
    assert.equal(hubReturnPath(value), '/hub');
  }
});

test('unscoped invitations and recovery links open the shared password screen', () => {
  for (const type of ['invite', 'recovery']) {
    assert.equal(emailReturnPath(null, type), '/account/password');
    assert.equal(emailReturnPath('https://outside.example', type), '/account/password');
  }
});

test('old staff email destinations and new client destinations remain valid', () => {
  for (const path of ['/admin/password', '/account/password', '/admin', '/hub', '/hub/books', '/projects', '/apps', '/finance', '/taxes']) {
    assert.equal(emailReturnPath(path, 'recovery'), path);
  }
});

test('verified signup, email change, and magic links default to the app launcher', () => {
  for (const type of ['signup', 'email', 'magiclink', 'email_change', undefined, 'unexpected']) assert.equal(emailReturnPath(null, type), '/hub');
});

test('staff destinations retain their original closed permission-independent routing', () => {
  for (const path of ['/apps', '/finance', '/taxes']) assert.equal(staffReturnPath(path), path);
  for (const path of ['/hub', '/projects', '/account/password', 'https://outside.example', null]) assert.equal(staffReturnPath(path), '/admin');
});
