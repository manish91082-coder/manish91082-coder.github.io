import pg from 'pg';import {createCheckoutPreview} from './checkout-preview.mjs';
let handler;export default {async fetch(request){if(!handler)handler=createCheckoutPreview({env:process.env,Client:pg.Client,authFetch:globalThis.fetch});return (await handler)(request);}};
