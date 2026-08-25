<?php
session_start();
include("session_making.php");
 $uid=$_REQUEST['id'];
 $rby=$_REQUEST['id2'];
 
 if(isset($_POST['but'])=='update'){
    $cid=$_REQUEST['coid'];
	 $cna=$_REQUEST['cna'];
	
	for($i=0; $i < count($cid); $i++)
	{
	$sqlup="update t_country set f_country='".$cna[$i]."'where f_counid='".$cid[$i]."'";
	$rs=mysql_query($sqlup);
	 
	}
 }
?>
<html>
<head>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<script language="javascript" src="ven_weit.js"></script>

<script type="text/javascript" language="javascript">

 </head>
</script>
<body onLoad="vendorfinal();">
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Country Updation </span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD">
        <br />
        <table width="65%" height="75" border="0" cellpadding="0" cellspacing="0">
<tr>
                           <td align="center" valign="middle">
                           <form id="form1" name="form1" method="post" action="admin_country_edit.php">
                             <table width="66%" height="90" border="0" cellpadding="0" cellspacing="0">
                               <tr>
                                 <td width="100%" height="30" align="center" valign="middle"><table width="98%" border="0" cellspacing="0" cellpadding="0">
                                   <tr>
                                     <td width="33%" height="30" align="center" valign="middle" class="tttxp">Sl.No</td>
                                     <td width="35%" height="30" align="left" valign="middle" class="tttxp">Country</td>
                                   </tr>
                                   <tr>
                                   <?php 
								 
									  $coqry="select * from  t_country where f_rateid in(select f_rateid from  t_rate_details where f_venid='$uid' AND f_rateby='$rby')";
										// $_SESSION['$raqry'] = $raqry;
                                         //$raq=mysql_query($raqry);
                                         //$rarw=mysql_fetch_array($raq);
										// $raid=$rarw['f_rateid'];
										
										 
										 //$coqry="select * from  t_country where f_rateid='$raid'";
                                         $coq=mysql_query($coqry);
										 $conum=mysql_num_rows($coq);
										 if($conum>0)
										 {
								 ?>
                                   <?php 
                                        $j=1;
                                        while($corw=mysql_fetch_array($coq))
										{ //echo "hi";
										     $coname=$corw['f_country'];
											 $coid=$corw['f_counid'];
											 $constatus = $corw['f_coun_status'];
                                        
                                        ?>
                                     <td height="35" align="center" valign="middle"><?php echo $j;?></td>
                                     <td height="35" align="left" valign="middle"><input type="text" name="cna[]" id="cna" value="<?php echo $coname;?>"/>
                                     <label>                                     </label></td>
                                     <input type="hidden" name="coid[]" id="coid" value="<?php echo $coid;?>" />
                                   </tr>
                                    <?php 
									     $j++;
									 
									 }
									 }
									 ?>
                                 </table>
                                   <input type="hidden" name="id" id="id" value="<?php echo $uid;?>" />
                                   <input type="hidden" name="id2" id="id2" value="<?php echo $rby;?>" />
                                    
                                     <input type="submit" name="but" value="update">
                                                                                                 </td>
                               </tr>
                               
                               <tr>
                                 <td height="30" align="center" valign="middle"><label></label></td>
                               </tr>
                             </table>
                             <br/>
                             <p>&nbsp;</p>
                           </form>                           						   </td>
              </tr>
            </table>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg"><?php echo $result1;?></td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
