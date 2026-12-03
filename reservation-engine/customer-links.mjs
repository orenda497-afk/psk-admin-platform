import {randomBytes,createHash} from 'node:crypto';
export function digestToken(token){if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error('Invalid token');return createHash('sha256').update(token).digest('hex');}
export function createToken(){const token=randomBytes(32).toString('base64url');return {token,digest:digestToken(token)};}
