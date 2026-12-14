package home.gnome.chef;

final class ChefDifficulty {
    static int level(String label){
        String key=label==null?"":label.toLowerCase(java.util.Locale.ROOT).replace('ё','е').trim();
        if(key.startsWith("легк")||key.startsWith("прост")||key.equals("easy"))return 1;
        if(key.startsWith("средн")||key.equals("medium"))return 2;
        if(key.startsWith("сложн")||key.startsWith("трудн")||key.equals("hard"))return 3;
        return 0;
    }
}
