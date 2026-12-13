import {test} from 'node:test';
import assert from 'node:assert/strict';
import {maxReceiptBytes,receiptImageType,receiptPathBelongsTo} from '../lib/repair-receipt.mjs';
const id='00000000-1122-4000-9000-000000000060',other='00000000-1122-4000-9000-000000000061';
test('receipt upload rejects non-images, incomplete headers and oversized files',()=>{
 assert.deepEqual(receiptImageType(Uint8Array.from([255,216,255,0,0,0,0,0,0,0,0,0])),{type:'image/jpeg',extension:'jpg'});
 assert.equal(receiptImageType(Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0])).type,'image/png');
 assert.equal(receiptImageType(Buffer.from('RIFF\0\0\0\0WEBP')).type,'image/webp');
 assert.equal(receiptImageType(Buffer.from('<svg onload="test"/>')),null);
 assert.equal(receiptImageType(Buffer.from([255,216,255])),null);
 assert.equal(receiptImageType(new Uint8Array(maxReceiptBytes+1)),null);
});
test('private receipt signer only accepts a canonical path for the requested repair',()=>{
 const path=`repairs/${id}/${other}/${other}.png`;
 assert.equal(receiptPathBelongsTo(path,id),true);
 for(const value of [path+'\n',path+'.html',`repairs/${other}/${other}/${other}.png`,`repairs/${id}/../${other}.jpg`,path.replace('/repairs','//repairs')+'/x',null])assert.equal(receiptPathBelongsTo(value,id),false);
});
