import "./ts-register.mjs";
import assert from "node:assert/strict";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
const dir = mkdtempSync(join(tmpdir(),"bike-stock-"));
process.env.BASESTACK_DB_FILE = join(dir,"test.db");
const {db,addCatalogItem,upsertBike,replaceBikeCosts,getBikeCosts,bikeCostVersion,receiveBikePart,deleteBike} = await import("../lib/db.ts");
try {
  const bike = upsertBike({make:"Test",model:"Test",year:2020,price_cents:90000,mileage:0});
  function part(name,stockQty) {
    addCatalogItem(name,2000,{stockQty});
    return db.prepare("SELECT id FROM parts_catalog WHERE name=?").get(name).id;
  }
  const a=part("test-one",5), b=part("test-two",1);
  const cost=(partId,qty,cents=100)=>({description:"test",cents,partId,qty,pending:0});
  const stock=id=>db.prepare("SELECT stock_qty FROM parts_catalog WHERE id=?").get(id).stock_qty;
  const save=rows=>replaceBikeCosts.immediate(bike,rows,"tester",true);
  const initial=[cost(a,2),cost(a,1),cost(null,1)];
  save(initial);
  save(initial);
  assert.equal(stock(a),2);
  assert.equal(db.prepare("SELECT count(*) n FROM audit_log WHERE action='bike.costs'").get().n,1);
  assert.throws(()=>save([cost(b,2)]),/stockShortage/);
  assert.equal(stock(a),2);
  assert.deepEqual(getBikeCosts(bike),initial);
  assert.throws(()=>replaceBikeCosts(bike,[],"tester",false),/inventoryRequired/);
  assert.throws(()=>replaceBikeCosts(bike,[],"tester",true,bikeCostVersion([])),/staleCosts/);
  save([cost(a,1,200),cost(b,1)]);
  assert.deepEqual([stock(a),stock(b)],[4,0]);
  save([cost(b,1,300)]);
  assert.deepEqual([stock(a),stock(b)],[5,0]);
  assert.throws(()=>deleteBike.immediate(bike,"tester",false),/inventoryRequired/);
  const order={...cost(b,3),pending:1};
  save([order]);
  assert.equal(stock(b),1);
  const version=bikeCostVersion(getBikeCosts(bike));
  assert.equal(receiveBikePart.immediate(bike,0,version,"tester"),true);
  assert.equal(receiveBikePart.immediate(bike,0,version,"tester"),false);
  assert.equal(stock(b),1);
  assert.equal(getBikeCosts(bike)[0].pending,0);
  save([]);
  assert.equal(stock(b),4);
  save([order]);
  deleteBike.immediate(bike,"tester",true);
  assert.deepEqual([stock(a),stock(b)],[5,4]);
  console.log("Bike cost stock tests passed");
} finally {
  db.close();
  rmSync(dir,{recursive:true,force:true});
}
