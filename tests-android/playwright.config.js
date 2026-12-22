const {defineConfig}=require('@playwright/test');
module.exports=defineConfig({testDir:'.',testIgnore:'alt.spec.js',workers:1,timeout:18e4,expect:{timeout:15e3},reporter:'list',outputDir:'../test-results'});
