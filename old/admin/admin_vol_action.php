<?php
include('../connection.php');

if(isset($_REQUEST['cal']))
{
  $qry="select * from t_idgen where f_name='t_volume'";
  $qr=mysql_query($qry);
  $res=mysql_fetch_array($qr);
  $id=$res['f_id'];
  
   $gen_id=$id+1;
  
  $hei=$_REQUEST['ht'];
  $wei=$_REQUEST['weit'];
  $bre=$_REQUEST['breth'];
  
  $vol=$hei*$wei*$bre/5000;
  
  $dat=date("Y-m-d");
 
  
    
    $query33="insert into t_volume values('$gen_id','$hei','$wei','$bre','$vol','$dat')";
    $qry=mysql_query($query33);
   if($qry)
    {
      mysql_query("update t_idgen set f_id='$gen_id' where f_name='t_volume'");	   
   }
  else
   {
      $result1 ="Record is failed to submit";
   }     
}
?>
