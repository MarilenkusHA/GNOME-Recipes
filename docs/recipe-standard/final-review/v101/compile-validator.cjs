const fs=require("fs"),Ajv=require("ajv/dist/2020").default,formats=require("ajv-formats"),standalone=require("ajv/dist/standalone").default,esbuild=require("esbuild");
const schema=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
const ajv=new Ajv({strict:false,allErrors:true,code:{source:true}});formats(ajv);
const validate=ajv.compile(schema),source=standalone(ajv,validate);
const path=require("path"),temp=path.join(path.dirname(process.argv[3]),"validate101-unbundled.cjs");
fs.writeFileSync(temp,source);
esbuild.buildSync({entryPoints:[temp],outfile:process.argv[3],bundle:true,platform:"browser",format:"iife",globalName:"GNOME_APP_VALIDATOR",nodePaths:(process.env.NODE_PATH||"").split(path.delimiter).filter(Boolean)});
fs.appendFileSync(process.argv[3],"\nglobalThis.validateApp101=GNOME_APP_VALIDATOR;\n");
