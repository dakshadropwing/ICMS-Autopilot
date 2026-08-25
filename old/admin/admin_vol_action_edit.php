<?php
include('../connection.php');

if(isset($_REQUEST['salsub']))
{
  $wid=$_REQUEST['id'];
  
  $hei=$_REQUEST['ht'];
  $wei=$_REQUEST['weit'];
  $bre=$_REQUEST['breth'];
  /*$cname = $_REQUEST['cname'];*/
  
  $vol=$hei*$wei*$bre/5000;
  
 
 
  
    
    $query6="update t_volume SET f_height='$hei',f_weight='$wei',f_breath='$bre',f_volum='$vol' where f_volid='".trim($wid)."'";
    $qry=mysql_query($query6);
   
     
}
?>
