    private final JSONObject[] sample=new JSONObject[2];

    private final class PaperTest{
        NotebookReader reader;
        long down;
        String photo(int id)throws Exception{
            try(java.io.InputStream stream=getAssets().open("art/photos/"+id+".img")){
                android.graphics.Bitmap src=android.graphics.BitmapFactory.decodeStream(stream);
                android.graphics.Bitmap bmp=android.graphics.Bitmap.createScaledBitmap(src,420,290,true);
                java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();
                bmp.compress(android.graphics.Bitmap.CompressFormat.JPEG,80,out);
                return android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP);
            }
        }
        void check(boolean ok,String name){
            if(!ok)throw new AssertionError(name);
            android.util.Log.i("PaperTest","PASS "+name+" frames="+NotebookCurl.frames);
        }
        void stage(int ms,Runnable action){handler.postDelayed(action,ms);}
        void touch(int action,float x,float y){
            long now=SystemClock.uptimeMillis();
            if(action==0)down=now;
            MotionEvent event=MotionEvent.obtain(down,now,action,x*reader.book.getWidth(),y*reader.book.getHeight(),0);
            reader.book.dispatchTouchEvent(event);event.recycle();
        }
        void swipe(int ms,int duration,float from,float to,float y){
            stage(ms,()->touch(0,from,y));
            int n=Math.max(4,duration/24);
            for(int i=1;i<=n;i++){
                float f=(float)i/n;
                stage(ms+duration*i/n,()->touch(2,from+(to-from)*f,y-.14f*f));
            }
            stage(ms+duration+15,()->touch(1,to,y-.14f));
        }
        void run(){
            try{
                sample[0]=new JSONObject().put("title","Домашний хлеб").put("photo",photo(1))
                    .put("ingredients","Мука, вода, соль").put("preparation","Дать тесту подняться.");
                StringBuilder lines=new StringBuilder();
                for(int i=1;i<=15;i++)lines.append(i+". Оставить тесто в тепле.\n");
                sample[1]=new JSONObject().put("title","Московские плюшки").put("photo",photo(6))
                    .put("preparation",lines.toString());
            }catch(Exception e){throw new AssertionError(e);}
            reader=new NotebookReader("offline",0,2,sample[0],0);
            reader.show();
            // The first page line count depends on the physical display. Choose enough
            // lines for two pages, so the boundary test needs no artificial jump.
            stage(650,()->{
                StringBuilder body=new StringBuilder();
                int lines=Math.max(8,reader.page.bodyHeight/reader.page.rowHeight);
                for(int i=1;i<=lines;i++)body.append(i+". Дать тесту отдохнуть.\n");
                try{sample[1].put("preparation",body.toString());}catch(Exception e){throw new AssertionError(e);}
            });
            reader.dialog.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            stage(950,()->{
                reader.turn(-1);
                check(!reader.busy&&!reader.left.isEnabled()&&reader.page.pages.size()==1,"first boundary");
                check(reader.motion(),"motion enabled");
                reader.right.performClick();
            });
            stage(2600,()->{
                check(reader.page.index==1&&reader.page.current==0&&NotebookCurl.frames>=3,"forward arrow and photos");
                reader.left.performClick();
            });
            stage(4080,()->check(reader.page.index==0&&!reader.busy,"reverse arrow"));
            stage(4150,()->touch(0,.98f,.95f));
            for(int i=1;i<=56;i++){
                float f=i/56f;stage(4150+i*25,()->touch(2,.98f-.56f*f,.95f-.26f*f));
            }
            stage(6250,()->check(reader.dragging&&reader.progress>.28f&&reader.curl!=null,"hold curved leaf"));
            for(int i=1;i<=38;i++){
                float f=i/38f;stage(6500+i*25,()->touch(2,.42f+.52f*f,.69f+.21f*f));
            }
            stage(7465,()->touch(1,.94f,.90f));
            stage(8000,()->check(!reader.busy&&reader.page.index==0,"drag cancellation"));
            swipe(8200,1450,.98f,.10f,.93f);
            stage(10400,()->check(reader.page.index==1&&!reader.busy,"slow completion"));
            swipe(10600,145,.96f,.12f,.51f);
            stage(11650,()->{
                check(reader.page.current==1&&!reader.busy,"fast swipe long note");
                reader.left.performClick();reader.right.performClick();reader.left.performClick();
            });
            stage(13000,()->{
                check(reader.page.current==0&&!reader.busy,"rapid taps serialized");
                reader.right.performClick();
            });
            stage(14300,()->{
                reader.turn(1);
                check(!reader.busy&&!reader.right.isEnabled(),"last boundary");
            });
            swipe(14500,720,.04f,.84f,.72f);
            stage(16100,()->{
                check(reader.page.current==reader.page.pages.size()-2&&!reader.busy,"reverse gesture");
                reader.right.performClick();
            });
            stage(16550,()->{check(reader.busy,"closing in motion");reader.dialog.dismiss();});
            stage(17400,()->check(!reader.busy&&reader.animator==null&&reader.curl==null,"disposed"));
        }
    }
